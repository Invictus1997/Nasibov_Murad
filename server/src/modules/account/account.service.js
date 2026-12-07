import bcrypt from 'bcrypt';
import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { deleteFile } from '../../utils/storage.js';

// Видалення акаунта (ТЗ 2.3, картка 3.6)

export const PURGE_AFTER_DAYS = 30;

// DELETE /api/me — м'яке видалення з підтвердженням паролем.
// Профіль, треки й плейлисти одразу зникають з публічного доступу (усі запити вже
// відсіюють users.deleted_at), сесії закриваються. Відновити можна входом протягом 30 днів.
export async function softDeleteAccount(user, body = {}) {
  const result = await pool.query('SELECT username, password_hash FROM users WHERE id = $1', [
    user.id,
  ]);
  const account = result.rows[0];

  if (account.password_hash) {
    const ok =
      typeof body.password === 'string' &&
      (await bcrypt.compare(body.password, account.password_hash));
    // 400, а не 401: 401 клієнт сприймає як прострочений токен і пробує оновити сесію
    if (!ok) throw httpError(400, 'WRONG_PASSWORD', 'Невірний пароль');
  } else if (body.username !== account.username) {
    // Акаунт через Google без пароля: підтвердження введенням username
    throw httpError(400, 'WRONG_CONFIRMATION', 'Введіть свій username для підтвердження');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1', [
      user.id,
    ]);
    await client.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const purgeAt = new Date();
  purgeAt.setDate(purgeAt.getDate() + PURGE_AFTER_DAYS);
  return { purge_at: purgeAt.toISOString() };
}

// Hard delete (фонова задача): записи в БД, аудіо, обкладинки й аватар у R2.
// Після цього username та email звільняються. Повертає кількість видалених акаунтів.
export async function purgeDeletedAccounts() {
  const due = await pool.query(
    `SELECT id, avatar_key FROM users
     WHERE deleted_at IS NOT NULL AND deleted_at <= NOW() - INTERVAL '${PURGE_AFTER_DAYS} days'`,
  );

  for (const user of due.rows) {
    const files = await pool.query('SELECT audio_key, cover_key FROM tracks WHERE author_id = $1', [
      user.id,
    ]);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Лайки користувача зникнуть каскадно — спершу прибираємо їх з лічильників
      await client.query(
        `UPDATE tracks SET like_count = GREATEST(0, like_count - 1)
         WHERE id IN (SELECT track_id FROM likes WHERE user_id = $1)`,
        [user.id],
      );
      // Треки, плейлисти, лайки, сесії й скарги видаляються каскадом (ON DELETE CASCADE)
      await client.query('DELETE FROM users WHERE id = $1', [user.id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // Файли — після коміту: якщо щось не видалиться, БД уже чиста,
    // а «осиротілі» файли прибере задача очищення незавершених завантажень
    const keys = [user.avatar_key, ...files.rows.flatMap((t) => [t.audio_key, t.cover_key])];
    for (const key of keys.filter(Boolean)) await deleteFile(key);
  }

  return due.rowCount;
}
