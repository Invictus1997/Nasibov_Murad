import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { getPaging, pagedResult } from '../../utils/pagination.js';
import { trackColumns, TRACK_JOINS, TRACK_IS_PUBLIC, mapTrack } from '../tracks/track.sql.js';
import { PLAYLIST_SELECT, mapPlaylist } from '../playlists/playlists.service.js';

// Пошук (ТЗ 8.1): частковий збіг без урахування регістру. Розширення pg_trgm є в міграції,
// similarity() піднімає вище результати, найближчі до запиту.

// % і _ у запиті — звичайні символи, а не шаблони LIKE
function likePattern(q) {
  return `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

// Кожен пошук повертає { where, order, from, columns, map } над спільними параметрами:
// $1 — шаблон ILIKE, $2 — сам запит (для similarity), $3 — id поточного користувача (лише треки).
const SEARCHES = {
  tracks: {
    from: `tracks t ${TRACK_JOINS}`,
    columns: trackColumns(3),
    where: `${TRACK_IS_PUBLIC} AND (
      t.title ILIKE $1 OR t.description ILIKE $1 OR g.name ILIKE $1
      OR u.username ILIKE $1 OR u.display_name ILIKE $1)`,
    order: 'similarity(t.title, $2) DESC, t.play_count DESC, t.created_at DESC',
    map: mapTrack,
  },
  users: {
    from: 'users u',
    columns: 'u.id, u.username, u.display_name, u.avatar_url, u.created_at',
    where: `u.deleted_at IS NULL AND u.is_banned = false
      AND (u.username ILIKE $1 OR u.display_name ILIKE $1)`,
    order: `GREATEST(similarity(u.username, $2), similarity(u.display_name, $2)) DESC,
      u.created_at DESC`,
    map: (row) => ({
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      created_at: row.created_at,
    }),
  },
  playlists: {
    // Лише публічні: не приватні, не приховані, власник активний
    where: `p.deleted_at IS NULL AND p.is_private = false AND p.is_hidden = false
      AND o.deleted_at IS NULL AND o.is_banned = false AND p.title ILIKE $1`,
    order: 'similarity(p.title, $2) DESC, p.created_at DESC',
    map: mapPlaylist,
  },
};

export async function search({ query, currentUserId }) {
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  if (q.length < 2) {
    throw httpError(400, 'VALIDATION_ERROR', 'Запит має містити щонайменше 2 символи');
  }
  if (q.length > 100) {
    throw httpError(400, 'VALIDATION_ERROR', 'Запит задовгий');
  }

  const type = query.type || 'tracks';
  const config = SEARCHES[type];
  if (!config) {
    throw httpError(400, 'VALIDATION_ERROR', 'type має бути tracks, users або playlists');
  }

  const paging = getPaging(query);
  // id користувача потрібен лише трекам (для is_liked)
  const params = [likePattern(q), q, ...(type === 'tracks' ? [currentUserId] : [])];

  // Плейлисти беруть готовий SELECT з playlists.service, щоб формат збігався з профілем
  const base =
    type === 'playlists'
      ? `${PLAYLIST_SELECT} WHERE ${config.where}`
      : `SELECT ${config.columns} FROM ${config.from} WHERE ${config.where}`;

  const countSql =
    type === 'playlists'
      ? `SELECT COUNT(*) FROM playlists p JOIN users o ON o.id = p.owner_id WHERE ${config.where}`
      : `SELECT COUNT(*) FROM ${config.from} WHERE ${config.where}`;

  // У COUNT немає $2/$3, тому передаємо лише шаблон
  const count = await pool.query(countSql, [params[0]]);
  const n = params.length;
  const result = await pool.query(
    `${base} ORDER BY ${config.order} LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, paging.limit, paging.offset],
  );

  return pagedResult(result.rows.map(config.map), parseInt(count.rows[0].count, 10), paging);
}
