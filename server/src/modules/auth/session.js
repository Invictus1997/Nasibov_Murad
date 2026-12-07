import { pool } from '../../config/db.js';
import { generateAccessToken, generateRefreshToken, hashToken } from '../../utils/token.js';

const REFRESH_EXPIRES_DAYS = 30;

// Створює нову сесію (рядок у таблиці sessions) і пару токенів.
// Те саме, що роблять register і login, винесено сюди для Google-входу та скидання пароля.
export async function createSession(user, { userAgent, ip } = {}) {
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_EXPIRES_DAYS);

  // У БД зберігаємо лише хеш refresh-токена, а не сам токен
  await pool.query(
    `INSERT INTO sessions (user_id, refresh_token_hash, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, hashToken(refreshToken), userAgent || null, ip || null, expiresAt],
  );

  return { accessToken, refreshToken };
}

// Поля користувача, які віддаємо фронтенду після входу
export const PUBLIC_USER_FIELDS =
  'id, email, username, display_name, role, avatar_url, quota_used_bytes, created_at';
