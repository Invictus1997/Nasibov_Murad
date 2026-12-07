import request from 'supertest';
import { app } from '../src/app.js';
import { resetDb, createTrack, auth, getQuota, pool } from './helpers.js';

// Квота: видалення треку звільняє місце (ТЗ 4.1, 4.3).
// Тести самого завантаження — у upload.test.js.

let users;

beforeEach(async () => {
  ({ users } = await resetDb());
});

afterAll(() => pool.end());

describe('Квота при видаленні треку', () => {
  test('видалення треку зменшує quota_used_bytes на розмір файлу', async () => {
    await createTrack(users.author.id, { sizeBytes: 5000 });
    const trackId = await createTrack(users.author.id, { sizeBytes: 3000 });
    expect(await getQuota(users.author.id)).toBe(8000);

    const res = await request(app).delete(`/api/tracks/${trackId}`).set(auth(users.author));

    expect(res.status).toBe(204);
    expect(await getQuota(users.author.id)).toBe(5000);
  });

  test('квота не стає відʼємною', async () => {
    const trackId = await createTrack(users.author.id, { sizeBytes: 3000 });
    await pool.query('UPDATE users SET quota_used_bytes = 100 WHERE id = $1', [users.author.id]);

    await request(app).delete(`/api/tracks/${trackId}`).set(auth(users.author));

    expect(await getQuota(users.author.id)).toBe(0);
  });

  test('повторне видалення не звільняє квоту вдруге', async () => {
    await createTrack(users.author.id, { sizeBytes: 5000 });
    const trackId = await createTrack(users.author.id, { sizeBytes: 3000 });

    await request(app).delete(`/api/tracks/${trackId}`).set(auth(users.author));
    const again = await request(app).delete(`/api/tracks/${trackId}`).set(auth(users.author));

    expect(again.status).toBe(404);
    expect(await getQuota(users.author.id)).toBe(5000);
  });

  test('чужий трек видалити не можна, квота не змінюється', async () => {
    const trackId = await createTrack(users.author.id, { sizeBytes: 3000 });

    const res = await request(app).delete(`/api/tracks/${trackId}`).set(auth(users.listener));

    expect(res.status).toBe(403);
    expect(await getQuota(users.author.id)).toBe(3000);
  });

  test('видалений трек у лайках має статус deleted', async () => {
    const trackId = await createTrack(users.author.id);
    await pool.query('INSERT INTO likes (user_id, track_id) VALUES ($1, $2)', [
      users.listener.id,
      trackId,
    ]);

    await request(app).delete(`/api/tracks/${trackId}`).set(auth(users.author));
    const res = await request(app).get('/api/users/listener/likes');

    expect(res.body.items[0].status).toBe('deleted');
    expect(res.body.items[0].audio_url).toBeNull();
  });
});
