// Спільні помічники для тестів: чиста база, тестові дані, токени.
import { pool } from '../src/config/db.js';
import { up, down } from '../migrations/1728320000000_initial-schema.js';
import { generateAccessToken } from '../src/utils/token.js';

// Виконує міграцію і чекає, поки SQL справді виконається
async function runMigration(fn) {
  let done;
  await fn({ sql: (text) => (done = pool.query(text)) });
  await done;
}

// Перед кожним набором тестів: схема з нуля + мінімальні дані
export async function resetDb() {
  await runMigration(down);
  await runMigration(up);

  const users = {};
  for (const [username, role] of [
    ['author', 'user'],
    ['listener', 'user'],
    ['moderator', 'moderator'],
    ['admin', 'admin'],
  ]) {
    const result = await pool.query(
      `INSERT INTO users (email, username, display_name, password_hash, role, quota_used_bytes)
       VALUES ($1, $2, $2, 'not-used-in-tests', $3, 0)
       RETURNING id, username, role`,
      [`${username}@test.local`, username, role],
    );
    users[username] = result.rows[0];
  }

  const genre = await pool.query("INSERT INTO genres (name) VALUES ('Rock') RETURNING id");
  return { users, genreId: genre.rows[0].id };
}

// Створює трек і одразу додає його розмір до квоти автора (як це робить завантаження)
export async function createTrack(
  authorId,
  { title = 'Test track', sizeBytes = 1000, hidden = false } = {},
) {
  const result = await pool.query(
    `INSERT INTO tracks (author_id, title, audio_url, audio_key, size_bytes, duration_seconds, is_hidden)
     VALUES ($1, $2, 'http://media/a.mp3', 'audio/a.mp3', $3, 120, $4)
     RETURNING id`,
    [authorId, title, sizeBytes, hidden],
  );
  await pool.query('UPDATE users SET quota_used_bytes = quota_used_bytes + $1 WHERE id = $2', [
    sizeBytes,
    authorId,
  ]);
  return result.rows[0].id;
}

// Заголовок Authorization для користувача (токен створюємо напряму, без логіну)
export function auth(user) {
  return { Authorization: `Bearer ${generateAccessToken(user)}` };
}

export async function getQuota(userId) {
  const result = await pool.query('SELECT quota_used_bytes FROM users WHERE id = $1', [userId]);
  return Number(result.rows[0].quota_used_bytes);
}

export { pool };
