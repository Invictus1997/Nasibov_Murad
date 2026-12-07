import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { getPaging, pagedResult } from '../../utils/pagination.js';

// Модерація (ТЗ 3.3–3.5). Доступ лише для moderator і admin — це перевіряє requireRole у routes.

async function findUser(userId) {
  const result = await pool.query(
    'SELECT id, username, role, is_banned FROM users WHERE id = $1 AND deleted_at IS NULL',
    [userId],
  );
  if (result.rowCount === 0) throw httpError(404, 'USER_NOT_FOUND', 'Користувача не знайдено');
  return result.rows[0];
}

// GET /api/admin/users?search= — пошук користувачів для адмін-панелі
export async function listUsers(query) {
  const paging = getPaging(query);
  const search = `%${(query.search || '').trim()}%`;
  const where = `WHERE deleted_at IS NULL AND (username ILIKE $1 OR display_name ILIKE $1 OR email ILIKE $1)`;

  const count = await pool.query(`SELECT COUNT(*) FROM users ${where}`, [search]);
  const result = await pool.query(
    `SELECT id, username, display_name, email, avatar_url, role, is_banned, created_at
     FROM users ${where}
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [search, paging.limit, paging.offset],
  );
  return pagedResult(result.rows, parseInt(count.rows[0].count, 10), paging);
}

// POST /api/admin/users/:id/ban і /unban
// Бан: is_banned = true і видаляємо всі сесії, тож refresh більше не спрацює.
// Його треки зникають з пошуку/профілю автоматично (умова u.is_banned = false у запитах).
export async function setBanned(moderator, userId, banned) {
  const target = await findUser(userId);

  if (target.id === moderator.id) {
    throw httpError(400, 'VALIDATION_ERROR', 'Не можна заблокувати самого себе');
  }
  // Модератор блокує лише звичайних користувачів, адмін — ще й модераторів
  const canBan =
    target.role === 'user' || (moderator.role === 'admin' && target.role === 'moderator');
  if (!canBan) {
    throw httpError(403, 'FORBIDDEN', 'Недостатньо прав, щоб заблокувати цього користувача');
  }

  await pool.query('UPDATE users SET is_banned = $1 WHERE id = $2', [banned, userId]);
  if (banned) {
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }
  return { id: target.id, username: target.username, is_banned: banned };
}

// POST /api/admin/tracks/:id/hide і /unhide, те саме для playlists
// table приходить лише з нашого коду ('tracks' або 'playlists'), не від користувача.
export async function setHidden(table, id, hidden) {
  const result = await pool.query(
    `UPDATE ${table} SET is_hidden = $1 WHERE id = $2 AND deleted_at IS NULL RETURNING id, is_hidden`,
    [hidden, id],
  );
  if (result.rowCount === 0) {
    throw table === 'tracks'
      ? httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено')
      : httpError(404, 'PLAYLIST_NOT_FOUND', 'Плейлист не знайдено');
  }
  return result.rows[0];
}

// PATCH /api/admin/users/:id/role — лише admin призначає і знімає модераторів (ТЗ 3.4).
// Адміна через API не призначаємо: перший адмін задається вручну в БД.
export async function setRole(admin, userId, role) {
  if (!['user', 'moderator'].includes(role)) {
    throw httpError(400, 'VALIDATION_ERROR', "Роль може бути лише 'user' або 'moderator'");
  }
  const target = await findUser(userId);
  if (target.id === admin.id || target.role === 'admin') {
    throw httpError(403, 'FORBIDDEN', 'Роль адміністратора змінити не можна');
  }

  await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, userId]);
  return { id: target.id, username: target.username, role };
}
