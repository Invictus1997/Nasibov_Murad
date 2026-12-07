import request from 'supertest';
import { app } from '../src/app.js';
import { resetDb, createTrack, auth, pool } from './helpers.js';

// Лайки (ТЗ 7, картка 2.6): лайк = збереження, лічильник like_count

let users;
let trackId;

beforeEach(async () => {
  ({ users } = await resetDb());
  trackId = await createTrack(users.author.id);
});

afterAll(() => pool.end());

const like = (user, id = trackId) => request(app).post(`/api/tracks/${id}/like`).set(auth(user));
const unlike = (user, id = trackId) =>
  request(app).delete(`/api/tracks/${id}/like`).set(auth(user));

async function likeRows() {
  const result = await pool.query('SELECT user_id FROM likes WHERE track_id = $1', [trackId]);
  return result.rows.map((row) => row.user_id);
}

test('лайк додає запис і збільшує like_count', async () => {
  const res = await like(users.listener);

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ liked: true, like_count: 1 });
  expect(await likeRows()).toEqual([users.listener.id]);
});

test('повторний лайк не помилка і не накручує лічильник', async () => {
  await like(users.listener);
  const again = await like(users.listener);

  expect(again.status).toBe(200);
  expect(again.body).toEqual({ liked: true, like_count: 1 });
});

test('лайки різних користувачів сумуються, зняття зменшує', async () => {
  await like(users.listener);
  await like(users.author);
  const res = await unlike(users.listener);

  expect(res.body).toEqual({ liked: false, like_count: 1 });
  expect(await likeRows()).toEqual([users.author.id]);
});

test('повторне зняття лайка не помилка і не йде в мінус', async () => {
  const res = await unlike(users.listener);

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ liked: false, like_count: 0 });
});

test('гостю — 401', async () => {
  const res = await request(app).post(`/api/tracks/${trackId}/like`);
  expect(res.status).toBe(401);
});

test('лайкнути видалений або прихований трек не можна — 404', async () => {
  const hidden = await createTrack(users.author.id, { hidden: true });
  await pool.query('UPDATE tracks SET deleted_at = NOW() WHERE id = $1', [trackId]);

  expect((await like(users.listener)).status).toBe(404);
  expect((await like(users.listener, hidden)).status).toBe(404);
  expect((await like(users.listener, '00000000-0000-0000-0000-000000000000')).status).toBe(404);
});

test('з видаленого треку лайк можна зняти (прибрати з «Лайків»)', async () => {
  await like(users.listener);
  await pool.query('UPDATE tracks SET deleted_at = NOW() WHERE id = $1', [trackId]);

  const res = await unlike(users.listener);

  expect(res.status).toBe(200);
  expect(await likeRows()).toEqual([]);
});

test('is_liked у треку і вкладка «Лайки» в профілі', async () => {
  await like(users.listener);

  const track = await request(app).get(`/api/tracks/${trackId}`).set(auth(users.listener));
  expect(track.body.track).toMatchObject({ is_liked: true, like_count: 1 });

  const likes = await request(app).get('/api/users/listener/likes');
  expect(likes.body.items.map((t) => t.id)).toEqual([trackId]);
});
