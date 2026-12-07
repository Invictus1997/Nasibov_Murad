import bcrypt from 'bcrypt';
import { pool } from '../../config/db.js';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
} from '../../utils/token.js';

const REFRESH_EXPIRES_DAYS = 30;

export async function registerUser({ email, username, display_name, password }) {
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedUsername = username.toLowerCase().trim();

  // 1. Check uniqueness
  const existingUser = await pool.query(
    'SELECT id, email, username FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2',
    [normalizedEmail, normalizedUsername],
  );

  if (existingUser.rowCount > 0) {
    const existing = existingUser.rows[0];
    if (existing.email.toLowerCase() === normalizedEmail) {
      const err = new Error('Користувач з такою поштою вже зареєстрований');
      err.status = 409;
      err.code = 'EMAIL_ALREADY_EXISTS';
      throw err;
    }
    if (existing.username.toLowerCase() === normalizedUsername) {
      const err = new Error("Це ім'я користувача вже зайняте");
      err.status = 409;
      err.code = 'USERNAME_TAKEN';
      throw err;
    }
  }

  // 2. Hash password
  const passwordHash = await bcrypt.hash(password, 10);

  // 3. Insert user (initial quota 2 GB = 2 * 1024 * 1024 * 1024 bytes)
  const result = await pool.query(
    `INSERT INTO users (email, username, display_name, password_hash, role, quota_used_bytes)
     VALUES ($1, $2, $3, $4, 'user', 0)
     RETURNING id, email, username, display_name, role, avatar_url, quota_used_bytes, created_at`,
    [normalizedEmail, username.trim(), display_name.trim(), passwordHash],
  );

  const newUser = result.rows[0];

  // 4. Generate Tokens and create session
  const accessToken = generateAccessToken(newUser);
  const refreshToken = generateRefreshToken(newUser);
  const refreshTokenHash = hashToken(refreshToken);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_EXPIRES_DAYS);

  await pool.query(
    `INSERT INTO sessions (user_id, refresh_token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [newUser.id, refreshTokenHash, expiresAt],
  );

  return {
    user: newUser,
    accessToken,
    refreshToken,
  };
}

// restore: true — користувач погодився відновити м'яко видалений акаунт (ТЗ 2.3)
export async function loginUser({ login, password, userAgent, ip, restore = false }) {
  const normalizedLogin = login.toLowerCase().trim();

  // 1. Find user by email or username
  const result = await pool.query(
    `SELECT id, email, username, display_name, password_hash, role,
            avatar_url, quota_used_bytes, is_banned, deleted_at
     FROM users
     WHERE (LOWER(email) = $1 OR LOWER(username) = $1)
       AND (deleted_at IS NULL OR deleted_at > NOW() - INTERVAL '30 days')
     ORDER BY deleted_at NULLS FIRST
     LIMIT 1`,
    [normalizedLogin],
  );

  if (result.rowCount === 0) {
    const err = new Error('Невірний логін або пароль');
    err.status = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  }

  const user = result.rows[0];

  if (user.is_banned) {
    const err = new Error('Ваш акаунт заблоковано модератором. Вхід неможливий');
    err.status = 403;
    err.code = 'ACCOUNT_BANNED';
    throw err;
  }

  if (!user.password_hash) {
    const err = new Error('Цей акаунт зареєстровано через сторонній сервіс (Google)');
    err.status = 400;
    err.code = 'OAUTH_ACCOUNT';
    throw err;
  }

  // 2. Verify password
  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    const err = new Error('Невірний логін або пароль');
    err.status = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  }

  // Акаунт видалено, але 30 днів ще не минуло: пропонуємо відновити (ТЗ 2.3).
  // Перевіряємо це лише після пароля, щоб не розкривати стан чужого акаунта.
  if (user.deleted_at && !restore) {
    const purgeAt = new Date(user.deleted_at);
    purgeAt.setDate(purgeAt.getDate() + 30);
    const err = new Error(
      `Акаунт видалено. Його можна відновити до ${purgeAt.toLocaleDateString('uk-UA')}`,
    );
    err.status = 403;
    err.code = 'ACCOUNT_DELETED';
    err.details = { deleted_at: user.deleted_at, purge_at: purgeAt.toISOString() };
    throw err;
  }
  if (user.deleted_at) {
    await pool.query('UPDATE users SET deleted_at = NULL, updated_at = NOW() WHERE id = $1', [
      user.id,
    ]);
  }

  // 3. Generate tokens
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  const refreshTokenHash = hashToken(refreshToken);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_EXPIRES_DAYS);

  // 4. Create Session
  await pool.query(
    `INSERT INTO sessions (user_id, refresh_token_hash, user_agent, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, refreshTokenHash, userAgent || null, ip || null, expiresAt],
  );

  // Strip sensitive fields
  delete user.password_hash;
  delete user.deleted_at;

  return {
    user,
    accessToken,
    refreshToken,
  };
}

export async function refreshSession({ refreshToken, userAgent, ip }) {
  if (!refreshToken) {
    const err = new Error('Refresh токен не надано');
    err.status = 401;
    err.code = 'TOKEN_MISSING';
    throw err;
  }

  const decoded = verifyRefreshToken(refreshToken);
  if (!decoded) {
    const err = new Error('Недійсний або прострочений refresh токен');
    err.status = 401;
    err.code = 'INVALID_TOKEN';
    throw err;
  }

  const oldTokenHash = hashToken(refreshToken);

  // Find active session in DB
  const sessionResult = await pool.query(
    `SELECT s.id, s.user_id, s.expires_at,
            u.id as u_id, u.email, u.username, u.display_name, u.role,
            u.avatar_url, u.quota_used_bytes, u.is_banned, u.deleted_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.refresh_token_hash = $1 AND s.expires_at > NOW()`,
    [oldTokenHash],
  );

  if (sessionResult.rowCount === 0) {
    const err = new Error('Сесія недійсна або була завершена');
    err.status = 401;
    err.code = 'SESSION_EXPIRED';
    throw err;
  }

  const session = sessionResult.rows[0];

  if (session.is_banned) {
    const err = new Error('Ваш акаунт заблоковано модератором. Вхід неможливий');
    err.status = 403;
    err.code = 'ACCOUNT_BANNED';
    throw err;
  }

  if (session.deleted_at) {
    const err = new Error('Акаунт видалено');
    err.status = 401;
    err.code = 'ACCOUNT_DELETED';
    throw err;
  }

  const user = {
    id: session.u_id,
    email: session.email,
    username: session.username,
    display_name: session.display_name,
    role: session.role,
    avatar_url: session.avatar_url,
    quota_used_bytes: session.quota_used_bytes,
  };

  // Generate new tokens (Rotation)
  const newAccessToken = generateAccessToken(user);
  const newRefreshToken = generateRefreshToken(user);
  const newRefreshTokenHash = hashToken(newRefreshToken);

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_EXPIRES_DAYS);

  // Update session with new hash and refresh expiration
  await pool.query(
    `UPDATE sessions
     SET refresh_token_hash = $1,
         user_agent = COALESCE($2, user_agent),
         ip = COALESCE($3, ip),
         expires_at = $4
     WHERE id = $5`,
    [newRefreshTokenHash, userAgent || null, ip || null, expiresAt, session.id],
  );

  return {
    user,
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logoutSession({ refreshToken }) {
  if (!refreshToken) return;
  const tokenHash = hashToken(refreshToken);
  await pool.query('DELETE FROM sessions WHERE refresh_token_hash = $1', [tokenHash]);
}
