import request from 'supertest';
import { app } from '../src/app.js';
import { resetDb, createTrack, auth, pool } from './helpers.js';

// Зарахування прослуховувань (ТЗ 6.3): не більше 1 за 30 хв від користувача або IP гостя

let users;
let trackId;

beforeEach(async () => {
  ({ users } = await resetDb());
  trackId = await createTrack(users.author.id);
});

afterAll(() => pool.end());

const play = (headers = {}) => request(app).post(`/api/tracks/${trackId}/plays`).set(headers);

async function playCount() {
  const result = await pool.query('SELECT play_count FROM tracks WHERE id = $1', [trackId]);
  return result.rows[0].play_count;
}

test('перше прослуховування зараховується і пишеться в plays', async () => {
  const res = await play(auth(users.listener));

  expect(res.status).toBe(200);
  expect(res.body.counted).toBe(true);
  expect(await playCount()).toBe(1);
  const plays = await pool.query('SELECT user_id FROM plays WHERE track_id = $1', [trackId]);
  expect(plays.rows[0].user_id).toBe(users.listener.id);
});

test('повторне від того ж користувача протягом 30 хв не зараховується', async () => {
  await play(auth(users.listener));
  const res = await play(auth(users.listener));

  expect(res.body.counted).toBe(false);
  expect(await playCount()).toBe(1);
});

test('інший користувач зараховується окремо', async () => {
  await play(auth(users.listener));
  await play(auth(users.moderator));
  expect(await playCount()).toBe(2);
});

test('гість обмежується за IP', async () => {
  expect((await play()).body.counted).toBe(true);
  expect((await play()).body.counted).toBe(false);
  expect(await playCount()).toBe(1);
});

test('через 30 хвилин прослуховування знову зараховується', async () => {
  await play(auth(users.listener));
  // "перемотуємо час": робимо попередній запис старшим на 31 хвилину
  await pool.query("UPDATE plays SET played_at = NOW() - INTERVAL '31 minutes'");

  const res = await play(auth(users.listener));
  expect(res.body.counted).toBe(true);
  expect(await playCount()).toBe(2);
});

test('прихований трек не можна зарахувати', async () => {
  await pool.query('UPDATE tracks SET is_hidden = true WHERE id = $1', [trackId]);
  const res = await play(auth(users.listener));
  expect(res.status).toBe(404);
});
