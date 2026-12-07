import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { getPaging, pagedResult } from '../../utils/pagination.js';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  makeKey,
  presignUpload,
  publicUrl,
  deleteFile,
} from '../../utils/storage.js';
import { trackColumns, TRACK_JOINS, mapTrack } from '../tracks/track.sql.js';

// Знаходить активного користувача за username (без урахування регістру).
// Видалений, заблокований або неіснуючий -> 404 (ТЗ: профіль приховується).
export async function findPublicUser(username) {
  const result = await pool.query(
    `SELECT id, username, display_name, avatar_url, created_at
     FROM users
     WHERE LOWER(username) = LOWER($1) AND deleted_at IS NULL AND is_banned = false`,
    [username],
  );
  if (result.rowCount === 0) {
    throw httpError(404, 'USER_NOT_FOUND', 'Користувача не знайдено');
  }
  return result.rows[0];
}

// GET /api/users/:username/tracks — треки автора, спочатку нові.
// Приховані модератором бачить лише сам власник.
export async function getUserTracks(username, currentUser, query) {
  const user = await findPublicUser(username);
  const paging = getPaging(query);
  const isOwner = currentUser?.id === user.id;

  const where = `WHERE t.author_id = $1 AND t.deleted_at IS NULL
                 ${isOwner ? '' : 'AND t.is_hidden = false'}`;

  const count = await pool.query(`SELECT COUNT(*) FROM tracks t ${where}`, [user.id]);

  const result = await pool.query(
    `SELECT ${trackColumns(2)}
     FROM tracks t ${TRACK_JOINS}
     ${where}
     ORDER BY t.created_at DESC
     LIMIT $3 OFFSET $4`,
    [user.id, currentUser?.id || null, paging.limit, paging.offset],
  );

  // Власнику показуємо свій прихований трек як доступний (з is_hidden: true)
  const items = result.rows.map((row) => mapTrack(isOwner ? { ...row, status: 'available' } : row));
  return pagedResult(items, parseInt(count.rows[0].count, 10), paging);
}

// GET /api/users/:username/likes — вподобані треки, спочатку останні лайкнуті.
// Видалені й приховані теж повертаємо, але зі status 'deleted' / 'unavailable' (ТЗ 4.3).
export async function getUserLikes(username, currentUser, query) {
  const user = await findPublicUser(username);
  const paging = getPaging(query);

  const count = await pool.query('SELECT COUNT(*) FROM likes WHERE user_id = $1', [user.id]);

  const result = await pool.query(
    `SELECT ${trackColumns(2)}
     FROM likes lk
     JOIN tracks t ON t.id = lk.track_id
     ${TRACK_JOINS}
     WHERE lk.user_id = $1
     ORDER BY lk.created_at DESC
     LIMIT $3 OFFSET $4`,
    [user.id, currentUser?.id || null, paging.limit, paging.offset],
  );

  return pagedResult(result.rows.map(mapTrack), parseInt(count.rows[0].count, 10), paging);
}

// POST /api/me/avatar/upload-url — крок 1 зміни аватара: видаємо pre-signed URL для R2
export async function createAvatarUploadUrl(user, { content_type, size_bytes }) {
  const extension = IMAGE_TYPES[content_type];
  if (!extension) {
    throw httpError(400, 'VALIDATION_ERROR', 'Аватар має бути у форматі JPG, PNG або WebP');
  }
  if (!Number(size_bytes) || Number(size_bytes) > MAX_IMAGE_BYTES) {
    throw httpError(400, 'VALIDATION_ERROR', 'Аватар має бути не більше 5 МБ');
  }

  const key = makeKey('avatars', user.id, extension);
  const upload_url = await presignUpload(key, content_type);
  return { upload_url, key };
}

// PATCH /api/me — зміна display_name та/або аватара.
// avatar_key: поля немає -> без змін; null -> прибрати; рядок -> новий аватар (крок 2).
export async function updateMe(user, body) {
  const changes = {};

  if (body.display_name !== undefined) {
    const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    if (name.length < 1 || name.length > 50) {
      throw httpError(
        400,
        'VALIDATION_ERROR',
        "Відображуване ім'я має містити від 1 до 50 символів",
      );
    }
    changes.display_name = name;
  }

  if (body.avatar_key !== undefined) {
    if (body.avatar_key === null) {
      changes.avatar_key = null;
      changes.avatar_url = null;
    } else if (
      typeof body.avatar_key === 'string' &&
      body.avatar_key.startsWith(`avatars/${user.id}/`)
    ) {
      // Ключ має бути саме з нашої папки, щоб не можна було підставити чужий файл
      changes.avatar_key = body.avatar_key;
      changes.avatar_url = publicUrl(body.avatar_key);
    } else {
      throw httpError(400, 'VALIDATION_ERROR', 'Некоректний ключ аватара');
    }
  }

  if (Object.keys(changes).length > 0) {
    // Будуємо "SET display_name = $1, avatar_url = $2 ..." лише з тих полів, що прийшли
    const columns = Object.keys(changes);
    const setSql = columns.map((col, i) => `${col} = $${i + 1}`).join(', ');
    const old = await pool.query('SELECT avatar_key FROM users WHERE id = $1', [user.id]);

    await pool.query(`UPDATE users SET ${setSql} WHERE id = $${columns.length + 1}`, [
      ...Object.values(changes),
      user.id,
    ]);

    // Старий аватар більше не потрібен -> видаляємо файл з R2
    const oldKey = old.rows[0].avatar_key;
    if (changes.avatar_key !== undefined && oldKey && oldKey !== changes.avatar_key) {
      await deleteFile(oldKey);
    }
  }

  const result = await pool.query(
    `SELECT id, email, username, display_name, role, avatar_url, quota_used_bytes, created_at
     FROM users WHERE id = $1`,
    [user.id],
  );
  return result.rows[0];
}
