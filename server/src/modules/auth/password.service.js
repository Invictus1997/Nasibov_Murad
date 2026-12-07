import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { hashToken } from '../../utils/token.js';
import { sendMail } from '../../utils/mailer.js';
import { checkPassword } from './auth.validator.js';

// Відновлення і зміна пароля (ТЗ 2.1, картка 3.2)

// POST /api/auth/forgot-password { email }
// Завжди відповідаємо однаково, щоб не можна було перевірити, чи існує такий email.
export async function requestPasswordReset(email) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const result = await pool.query(
    'SELECT id, email FROM users WHERE LOWER(email) = $1 AND deleted_at IS NULL AND is_banned = false',
    [normalized],
  );
  if (result.rowCount === 0) return;
  const user = result.rows[0];

  // Одноразовий випадковий токен. У БД — лише його хеш, у листі — сам токен.
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
    [user.id, hashToken(token)],
  );

  const link = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
  await sendMail({
    to: user.email,
    subject: 'Відновлення пароля SoundClaude',
    text: `Щоб задати новий пароль, перейдіть за посиланням (діє 1 годину):\n${link}\n\nЯкщо ви не просили відновлення, просто проігноруйте цей лист.`,
  });
}

// POST /api/auth/reset-password { token, password }
// Після зміни пароля завершуємо ВСІ сесії користувача (ТЗ 2.1).
export async function resetPassword(token, password) {
  const passwordError = checkPassword(password);
  if (passwordError) throw httpError(400, 'VALIDATION_ERROR', passwordError);

  const result = await pool.query(
    `SELECT id, user_id FROM password_resets
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()`,
    [hashToken(token || '')],
  );
  if (result.rowCount === 0) {
    throw httpError(400, 'INVALID_RESET_TOKEN', 'Посилання недійсне або застаріле. Запросіть нове');
  }
  const reset = result.rows[0];

  const passwordHash = await bcrypt.hash(password, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
      passwordHash,
      reset.user_id,
    ]);
    await client.query('UPDATE password_resets SET used_at = NOW() WHERE id = $1', [reset.id]);
    await client.query('DELETE FROM sessions WHERE user_id = $1', [reset.user_id]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// POST /api/auth/change-password { current_password, new_password } — для того, хто увійшов.
// Завершуємо всі ІНШІ сесії, а поточну (з cookie) залишаємо.
export async function changePassword(
  user,
  currentRefreshToken,
  { current_password, new_password },
) {
  const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  const { password_hash } = result.rows[0];

  // У Google-акаунта пароля може не бути — тоді старий пароль не питаємо
  if (password_hash) {
    const ok =
      typeof current_password === 'string' &&
      (await bcrypt.compare(current_password, password_hash));
    if (!ok) throw httpError(400, 'INVALID_PASSWORD', 'Поточний пароль невірний');
  }

  const passwordError = checkPassword(new_password);
  if (passwordError) throw httpError(400, 'VALIDATION_ERROR', passwordError);

  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
    await bcrypt.hash(new_password, 10),
    user.id,
  ]);
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND refresh_token_hash <> $2', [
    user.id,
    hashToken(currentRefreshToken || ''),
  ]);
}
