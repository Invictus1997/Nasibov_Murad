import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { createSession, PUBLIC_USER_FIELDS } from './session.js';

// Вхід через Google (ТЗ 2.1).
// Як це працює:
// 1) На фронтенді кнопка Google (Google Identity Services) повертає credential — це JWT від Google.
// 2) Фронт шле його нам: POST /api/auth/google { credential }.
// 3) Ми перевіряємо підпис через бібліотеку Google і дістаємо email і google_id (sub).
// 4) Є акаунт з цим google_id -> вхід. Є акаунт з таким email -> прив'язуємо Google і входимо.
//    Немає -> просимо обрати username (POST /api/auth/google/complete).

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const googleClient = new OAuth2Client(CLIENT_ID);
const SIGNUP_SECRET =
  process.env.JWT_ACCESS_SECRET || 'dev-access-secret-fallback-minimum-32-chars';

async function verifyGoogleCredential(credential) {
  if (!CLIENT_ID) {
    throw httpError(503, 'GOOGLE_NOT_CONFIGURED', 'Вхід через Google не налаштовано на сервері');
  }
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload.email_verified) throw new Error('email not verified');
    return { googleId: payload.sub, email: payload.email.toLowerCase(), name: payload.name || '' };
  } catch {
    throw httpError(401, 'INVALID_GOOGLE_TOKEN', 'Не вдалося підтвердити вхід через Google');
  }
}

async function loginExisting(user, meta) {
  if (user.is_banned) {
    throw httpError(403, 'ACCOUNT_BANNED', 'Ваш акаунт заблоковано модератором. Вхід неможливий');
  }
  const tokens = await createSession(user, meta);
  const result = await pool.query(`SELECT ${PUBLIC_USER_FIELDS} FROM users WHERE id = $1`, [
    user.id,
  ]);
  return { user: result.rows[0], ...tokens };
}

// POST /api/auth/google
// restore: true — користувач погодився відновити м'яко видалений акаунт (ТЗ 2.3)
export async function googleLogin(credential, meta, { restore = false } = {}) {
  const google = await verifyGoogleCredential(credential);

  // 0. Акаунт з цим Google чи email видалено менш ніж 30 днів тому: пропонуємо відновити.
  // Без цього вхід доходив до вибору username і падав на зайнятому email.
  const deleted = await pool.query(
    `SELECT id, username, role, is_banned, deleted_at FROM users
     WHERE (google_id = $1 OR LOWER(email) = $2)
       AND deleted_at IS NOT NULL AND deleted_at > NOW() - INTERVAL '30 days'
     LIMIT 1`,
    [google.googleId, google.email],
  );
  if (deleted.rowCount > 0) {
    const account = deleted.rows[0];
    if (!restore) {
      const purgeAt = new Date(account.deleted_at);
      purgeAt.setDate(purgeAt.getDate() + 30);
      const err = httpError(
        403,
        'ACCOUNT_DELETED',
        `Акаунт видалено. Його можна відновити до ${purgeAt.toLocaleDateString('uk-UA')}`,
      );
      err.details = { purge_at: purgeAt.toISOString() };
      throw err;
    }
    await pool.query(
      'UPDATE users SET deleted_at = NULL, google_id = $1, updated_at = NOW() WHERE id = $2',
      [google.googleId, account.id],
    );
    return loginExisting(account, meta);
  }

  // 1. Уже входив через Google
  const byGoogle = await pool.query(
    'SELECT id, username, role, is_banned FROM users WHERE google_id = $1 AND deleted_at IS NULL',
    [google.googleId],
  );
  if (byGoogle.rowCount > 0) return loginExisting(byGoogle.rows[0], meta);

  // 2. Є акаунт з таким самим email -> прив'язуємо до нього Google
  const byEmail = await pool.query(
    'SELECT id, username, role, is_banned FROM users WHERE LOWER(email) = $1 AND deleted_at IS NULL',
    [google.email],
  );
  if (byEmail.rowCount > 0) {
    await pool.query('UPDATE users SET google_id = $1, email_verified = true WHERE id = $2', [
      google.googleId,
      byEmail.rows[0].id,
    ]);
    return loginExisting(byEmail.rows[0], meta);
  }

  // 3. Новий користувач: даємо тимчасовий токен (15 хв), з яким він обере username
  const signupToken = jwt.sign({ type: 'google_signup', ...google }, SIGNUP_SECRET, {
    expiresIn: '15m',
  });
  return { needsUsername: true, signupToken, email: google.email, display_name: google.name };
}

// POST /api/auth/google/complete { signupToken, username }
export async function completeGoogleSignup({ signupToken, username }, meta) {
  let google;
  try {
    google = jwt.verify(signupToken, SIGNUP_SECRET);
    if (google.type !== 'google_signup') throw new Error();
  } catch {
    throw httpError(401, 'INVALID_TOKEN', 'Час на реєстрацію минув. Увійдіть через Google ще раз');
  }

  const name = typeof username === 'string' ? username.trim() : '';
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(name)) {
    throw httpError(
      400,
      'VALIDATION_ERROR',
      "Ім'я користувача: 3–30 символів, латинські літери, цифри та «_»",
    );
  }

  const taken = await pool.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1)', [name]);
  if (taken.rowCount > 0) {
    throw httpError(409, 'USERNAME_TAKEN', "Це ім'я користувача вже зайняте");
  }

  // password_hash = NULL: у такого акаунта немає пароля, лише Google
  const displayName = (google.name || name).slice(0, 50);
  let result;
  try {
    result = await pool.query(
      `INSERT INTO users (email, username, display_name, google_id, email_verified)
       VALUES ($1, $2, $3, $4, true)
       RETURNING id, username, role, is_banned`,
      [google.email, name, displayName, google.googleId],
    );
  } catch (err) {
    // 23505: email або username вже зайняті (напр. видалений акаунт з тим самим email)
    if (err.code === '23505') {
      throw httpError(409, 'ACCOUNT_EXISTS', 'Акаунт з таким email або іменем вже існує');
    }
    throw err;
  }
  return loginExisting(result.rows[0], meta);
}
