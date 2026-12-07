import bcrypt from 'bcrypt';
import request from 'supertest';
import { app } from '../src/app.js';
import { purgeDeletedAccounts } from '../src/modules/account/account.service.js';
import { resetDb, createTrack, auth, pool } from './helpers.js';

// Видалення акаунта (ТЗ 2.3, картка 3.6)

const PASSWORD = 'Secret123';
let users;

beforeEach(async () => {
  ({ users } = await resetDb());
  const hash = await bcrypt.hash(PASSWORD, 4);
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, users.author.id]);
});

afterAll(() => pool.end());

const deleteMe = (body) => request(app).delete('/api/me').set(auth(users.author)).send(body);
const login = (body) =>
  request(app)
    .post('/api/auth/login')
    .send({ login: 'author', password: PASSWORD, ...body });

async function deletedAt() {
  const result = await pool.query('SELECT deleted_at FROM users WHERE id = $1', [users.author.id]);
  return result.rows[0]?.deleted_at ?? null;
}

test('невірний пароль — 400, акаунт не видаляється', async () => {
  const res = await deleteMe({ password: 'wrong' });
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('WRONG_PASSWORD');
  expect(await deletedAt()).toBeNull();
});

test('м’яке видалення: профіль і треки зникають, у чужих плейлистах — «Видалено автором»', async () => {
  const trackId = await createTrack(users.author.id, { title: 'Mine' });
  const playlist = await pool.query(
    "INSERT INTO playlists (owner_id, title) VALUES ($1, 'Mix') RETURNING id",
    [users.listener.id],
  );
  await pool.query(
    'INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES ($1, $2, 1)',
    [playlist.rows[0].id, trackId],
  );

  const res = await deleteMe({ password: PASSWORD });

  expect(res.status).toBe(200);
  expect(res.body.purge_at).toBeDefined();
  expect(await deletedAt()).not.toBeNull();
  expect((await request(app).get('/api/users/author')).status).toBe(404);
  expect((await request(app).get(`/api/tracks/${trackId}`)).status).toBe(404);
  const list = await request(app).get(`/api/playlists/${playlist.rows[0].id}`);
  expect(list.body.playlist.tracks[0].status).toBe('deleted');
  // Сесії закриті: старий токен більше не працює
  expect((await request(app).get('/api/auth/me').set(auth(users.author))).status).toBe(401);
});

test('вхід після видалення пропонує відновити; restore повертає акаунт', async () => {
  await deleteMe({ password: PASSWORD });

  const offer = await login();
  expect(offer.status).toBe(403);
  expect(offer.body.error.code).toBe('ACCOUNT_DELETED');
  expect(offer.body.error.details.purge_at).toBeDefined();

  const restored = await login({ restore: true });
  expect(restored.status).toBe(200);
  expect(restored.body.accessToken).toBeDefined();
  expect(await deletedAt()).toBeNull();
  expect((await request(app).get('/api/users/author')).status).toBe(200);
});

test('стан видаленого акаунта не розкривається без правильного пароля', async () => {
  await deleteMe({ password: PASSWORD });
  const res = await login({ password: 'wrong' });
  expect(res.status).toBe(401);
  expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
});

test('через 30 днів акаунт видаляється остаточно, лайки знімаються з лічильників', async () => {
  const ownTrack = await createTrack(users.author.id);
  const otherTrack = await createTrack(users.listener.id);
  await pool.query('INSERT INTO likes (user_id, track_id) VALUES ($1, $2)', [
    users.author.id,
    otherTrack,
  ]);
  await pool.query('UPDATE tracks SET like_count = 1 WHERE id = $1', [otherTrack]);
  await pool.query("UPDATE users SET deleted_at = NOW() - INTERVAL '31 days' WHERE id = $1", [
    users.author.id,
  ]);
  // Ще не час: видалений 10 днів тому
  await pool.query("UPDATE users SET deleted_at = NOW() - INTERVAL '10 days' WHERE id = $1", [
    users.moderator.id,
  ]);

  expect(await purgeDeletedAccounts()).toBe(1);

  const gone = await pool.query('SELECT 1 FROM users WHERE id = $1', [users.author.id]);
  expect(gone.rowCount).toBe(0);
  const tracks = await pool.query('SELECT 1 FROM tracks WHERE id = $1', [ownTrack]);
  expect(tracks.rowCount).toBe(0);
  const likes = await pool.query('SELECT like_count FROM tracks WHERE id = $1', [otherTrack]);
  expect(likes.rows[0].like_count).toBe(0);
  const waiting = await pool.query('SELECT 1 FROM users WHERE id = $1', [users.moderator.id]);
  expect(waiting.rowCount).toBe(1);

  // username звільнився
  const again = await request(app).post('/api/auth/register').send({
    email: 'author@test.local',
    username: 'author',
    display_name: 'New',
    password: 'Password1',
  });
  expect(again.status).toBe(201);
});

test('після 30 днів увійти й відновити вже не можна', async () => {
  await pool.query("UPDATE users SET deleted_at = NOW() - INTERVAL '31 days' WHERE id = $1", [
    users.author.id,
  ]);
  const res = await login({ restore: true });
  expect(res.status).toBe(401);
});

test('GET /api/me/quota — використано і вільно', async () => {
  await createTrack(users.author.id, { sizeBytes: 5000 });
  const res = await request(app).get('/api/me/quota').set(auth(users.author));
  expect(res.status).toBe(200);
  expect(res.body).toEqual({
    quota_bytes: 2048 * 1024 * 1024,
    used_bytes: 5000,
    free_bytes: 2048 * 1024 * 1024 - 5000,
  });
});
