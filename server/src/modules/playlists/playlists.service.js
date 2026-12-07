import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { getPaging, pagedResult } from '../../utils/pagination.js';
import { trackColumns, TRACK_JOINS, TRACK_IS_PUBLIC, mapTrack } from '../tracks/track.sql.js';
import { findTrackRow } from '../tracks/tracks.service.js';
import { findPublicUser } from '../users/users.service.js';

const MAX_TRACKS = 500; // ТЗ 5.1

// Короткий формат плейлиста (для списків). Обкладинка = обкладинка першого доступного треку.
export const PLAYLIST_SELECT = `
  SELECT p.id, p.title, p.is_private, p.is_hidden, p.deleted_at, p.created_at, p.updated_at,
         o.id AS owner_id, o.username AS owner_username, o.display_name AS owner_display_name,
         o.avatar_url AS owner_avatar_url, o.is_banned AS owner_banned, o.deleted_at AS owner_deleted,
         (SELECT COUNT(*) FROM playlist_tracks pt WHERE pt.playlist_id = p.id)::int AS track_count,
         (SELECT t.cover_url
            FROM playlist_tracks pt
            JOIN tracks t ON t.id = pt.track_id
            JOIN users u ON u.id = t.author_id
           WHERE pt.playlist_id = p.id AND ${TRACK_IS_PUBLIC}
           ORDER BY pt.position
           LIMIT 1) AS cover_url
  FROM playlists p
  JOIN users o ON o.id = p.owner_id`;

export function mapPlaylist(row) {
  return {
    id: row.id,
    title: row.title,
    is_private: row.is_private,
    cover_url: row.cover_url,
    track_count: row.track_count,
    owner: {
      id: row.owner_id,
      username: row.owner_username,
      display_name: row.owner_display_name,
      avatar_url: row.owner_avatar_url,
    },
  };
}

function validateTitle(title) {
  const value = typeof title === 'string' ? title.trim() : '';
  if (value.length < 1 || value.length > 100) {
    throw httpError(400, 'VALIDATION_ERROR', 'Назва плейлиста має містити від 1 до 100 символів');
  }
  return value;
}

const notFound = () => httpError(404, 'PLAYLIST_NOT_FOUND', 'Плейлист не знайдено');

// Чи може цей користувач (або гість) бачити плейлист.
// Приватний бачить лише власник — для інших 404, «недоступний навіть за посиланням» (ТЗ 5.1).
function canView(row, user) {
  const isOwner = user?.id === row.owner_id;
  const isStaff = ['admin', 'moderator'].includes(user?.role);
  if (row.deleted_at) return false;
  if (isOwner) return true;
  if (row.is_private || row.owner_banned || row.owner_deleted) return false;
  if (row.is_hidden && !isStaff) return false;
  return true;
}

// Повний плейлист для сторінки: короткий формат + усі треки за порядком (зі status)
export async function getPlaylist(playlistId, user) {
  const result = await pool.query(`${PLAYLIST_SELECT} WHERE p.id = $1`, [playlistId]);
  const row = result.rows[0];
  if (!row || !canView(row, user)) throw notFound();

  const tracks = await pool.query(
    `SELECT ${trackColumns(2)}, pt.position, pt.added_at
     FROM playlist_tracks pt
     JOIN tracks t ON t.id = pt.track_id
     ${TRACK_JOINS}
     WHERE pt.playlist_id = $1
     ORDER BY pt.position`,
    [playlistId, user?.id || null],
  );

  return {
    ...mapPlaylist(row),
    is_hidden: row.is_hidden,
    created_at: row.created_at,
    updated_at: row.updated_at,
    tracks: tracks.rows.map((t) => ({
      ...mapTrack(t),
      position: t.position,
      added_at: t.added_at,
    })),
  };
}

// Для змін: плейлист має бути видимий користувачу і належати йому
async function getOwnPlaylist(playlistId, user) {
  const result = await pool.query(`${PLAYLIST_SELECT} WHERE p.id = $1`, [playlistId]);
  const row = result.rows[0];
  if (!row || !canView(row, user)) throw notFound();
  if (row.owner_id !== user.id) {
    throw httpError(403, 'FORBIDDEN', 'Змінювати плейлист може лише власник');
  }
  return row;
}

// POST /api/playlists
export async function createPlaylist(user, body) {
  const title = validateTitle(body.title);
  const result = await pool.query(
    'INSERT INTO playlists (owner_id, title, is_private) VALUES ($1, $2, $3) RETURNING id',
    [user.id, title, body.is_private === true],
  );
  return getPlaylist(result.rows[0].id, user);
}

// PATCH /api/playlists/:id — назва та/або приватність
export async function updatePlaylist(playlistId, user, body) {
  await getOwnPlaylist(playlistId, user);

  if (body.title !== undefined) {
    await pool.query('UPDATE playlists SET title = $1 WHERE id = $2', [
      validateTitle(body.title),
      playlistId,
    ]);
  }
  if (body.is_private !== undefined) {
    if (typeof body.is_private !== 'boolean') {
      throw httpError(400, 'VALIDATION_ERROR', 'is_private має бути true або false');
    }
    await pool.query('UPDATE playlists SET is_private = $1 WHERE id = $2', [
      body.is_private,
      playlistId,
    ]);
  }
  return getPlaylist(playlistId, user);
}

// DELETE /api/playlists/:id — м'яке видалення, треки не чіпаємо (ТЗ 5.2)
export async function deletePlaylist(playlistId, user) {
  await getOwnPlaylist(playlistId, user);
  await pool.query('UPDATE playlists SET deleted_at = NOW() WHERE id = $1', [playlistId]);
}

// POST /api/playlists/:id/tracks — додати трек у кінець
export async function addTrack(playlistId, user, trackId) {
  await getOwnPlaylist(playlistId, user);

  const track = trackId ? await findTrackRow(trackId) : null;
  if (!track || track.status !== 'available') {
    throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
  }

  const stats = await pool.query(
    `SELECT COUNT(*)::int AS count,
            COALESCE(MAX(position), 0) AS max_position,
            BOOL_OR(track_id = $2) AS already
     FROM playlist_tracks WHERE playlist_id = $1`,
    [playlistId, trackId],
  );
  const { count, max_position, already } = stats.rows[0];

  if (already) {
    throw httpError(409, 'TRACK_ALREADY_IN_PLAYLIST', 'Трек вже у плейлисті');
  }
  if (count >= MAX_TRACKS) {
    throw httpError(422, 'PLAYLIST_FULL', 'У плейлисті вже 500 треків');
  }

  try {
    await pool.query(
      'INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES ($1, $2, $3)',
      [playlistId, trackId, max_position + 1],
    );
  } catch (err) {
    // 23505 = порушення унікального ключа (playlist_id, track_id): два запити одночасно
    if (err.code === '23505')
      throw httpError(409, 'TRACK_ALREADY_IN_PLAYLIST', 'Трек вже у плейлисті');
    throw err;
  }
  await pool.query('UPDATE playlists SET updated_at = NOW() WHERE id = $1', [playlistId]);

  return { playlist_id: playlistId, track_id: trackId, position: max_position + 1 };
}

// DELETE /api/playlists/:id/tracks/:trackId — прибрати трек (будь-який, навіть видалений)
export async function removeTrack(playlistId, user, trackId) {
  await getOwnPlaylist(playlistId, user);
  await pool.query('DELETE FROM playlist_tracks WHERE playlist_id = $1 AND track_id = $2', [
    playlistId,
    trackId,
  ]);
}

// PUT /api/playlists/:id/order — новий порядок усіх треків (для перетягування, картка 3.10)
export async function reorderTracks(playlistId, user, trackIds) {
  await getOwnPlaylist(playlistId, user);

  const current = await pool.query('SELECT track_id FROM playlist_tracks WHERE playlist_id = $1', [
    playlistId,
  ]);
  const currentIds = current.rows.map((r) => r.track_id).sort();
  const sameSet =
    Array.isArray(trackIds) &&
    trackIds.length === currentIds.length &&
    [...trackIds].sort().every((id, i) => id === currentIds[i]);
  if (!sameSet) {
    throw httpError(400, 'VALIDATION_ERROR', 'Список треків не збігається з плейлистом');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < trackIds.length; i++) {
      await client.query(
        'UPDATE playlist_tracks SET position = $1 WHERE playlist_id = $2 AND track_id = $3',
        [i + 1, playlistId, trackIds[i]],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// GET /api/users/:username/playlists — спочатку нові. Приватні й приховані бачить лише власник.
export async function getUserPlaylists(username, user, query) {
  const owner = await findPublicUser(username);
  const paging = getPaging(query);
  const isOwner = user?.id === owner.id;

  const where = `WHERE p.owner_id = $1 AND p.deleted_at IS NULL
                 ${isOwner ? '' : 'AND p.is_private = false AND p.is_hidden = false'}`;

  const count = await pool.query(`SELECT COUNT(*) FROM playlists p ${where}`, [owner.id]);
  const result = await pool.query(
    `${PLAYLIST_SELECT} ${where} ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,
    [owner.id, paging.limit, paging.offset],
  );

  return pagedResult(result.rows.map(mapPlaylist), parseInt(count.rows[0].count, 10), paging);
}
