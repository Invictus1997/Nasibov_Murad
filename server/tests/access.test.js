import request from 'supertest';
import { app } from '../src/app.js';
import { resetDb, createTrack, auth, pool } from './helpers.js';

// Права доступу: гість, автор, інший користувач, модератор, адмін (ТЗ розділ 3)

let users;

beforeEach(async () => {
  ({ users } = await resetDb());
});

afterAll(() => pool.end());

describe('Редагування треку', () => {
  test('гість отримує 401', async () => {
    const trackId = await createTrack(users.author.id);
    const res = await request(app).patch(`/api/tracks/${trackId}`).send({ title: 'Нова' });
    expect(res.status).toBe(401);
  });

  test('інший користувач отримує 403', async () => {
    const trackId = await createTrack(users.author.id);
    const res = await request(app)
      .patch(`/api/tracks/${trackId}`)
      .set(auth(users.listener))
      .send({ title: 'Нова' });
    expect(res.status).toBe(403);
  });

  test('автор може змінити назву', async () => {
    const trackId = await createTrack(users.author.id);
    const res = await request(app)
      .patch(`/api/tracks/${trackId}`)
      .set(auth(users.author))
      .send({ title: 'Нова' });
    expect(res.status).toBe(200);
    expect(res.body.track.title).toBe('Нова');
  });
});

describe('Прихований трек', () => {
  test('гість і інший користувач не бачать, автор і модератор бачать', async () => {
    const trackId = await createTrack(users.author.id, { hidden: true });
    const url = `/api/tracks/${trackId}`;

    expect((await request(app).get(url)).status).toBe(404);
    expect((await request(app).get(url).set(auth(users.listener))).status).toBe(404);
    expect((await request(app).get(url).set(auth(users.author))).status).toBe(200);
    expect((await request(app).get(url).set(auth(users.moderator))).status).toBe(200);
  });

  test('модератор приховує трек, і він зникає зі списку', async () => {
    const trackId = await createTrack(users.author.id);

    const res = await request(app)
      .post(`/api/admin/tracks/${trackId}/hide`)
      .set(auth(users.moderator));
    expect(res.status).toBe(200);

    const list = await request(app).get('/api/tracks');
    expect(list.body.items).toHaveLength(0);
  });
});

describe('Приватний плейлист', () => {
  test('бачить лише власник, для інших 404', async () => {
    const created = await request(app)
      .post('/api/playlists')
      .set(auth(users.author))
      .send({ title: 'Мій', is_private: true });
    expect(created.status).toBe(201);
    const url = `/api/playlists/${created.body.playlist.id}`;

    expect((await request(app).get(url)).status).toBe(404);
    expect((await request(app).get(url).set(auth(users.listener))).status).toBe(404);
    expect((await request(app).get(url).set(auth(users.author))).status).toBe(200);
  });
});

describe('Модерація', () => {
  test('звичайний користувач не має доступу до /api/admin', async () => {
    const res = await request(app).get('/api/admin/users').set(auth(users.listener));
    expect(res.status).toBe(403);
  });

  test('заблокований користувач отримує 403 і втрачає сесії', async () => {
    await pool.query(
      "INSERT INTO sessions (user_id, refresh_token_hash, expires_at) VALUES ($1, 'x', NOW() + INTERVAL '1 day')",
      [users.listener.id],
    );

    const ban = await request(app)
      .post(`/api/admin/users/${users.listener.id}/ban`)
      .set(auth(users.moderator));
    expect(ban.status).toBe(200);

    const me = await request(app).get('/api/auth/me').set(auth(users.listener));
    expect(me.status).toBe(403);

    const sessions = await pool.query('SELECT COUNT(*) FROM sessions WHERE user_id = $1', [
      users.listener.id,
    ]);
    expect(Number(sessions.rows[0].count)).toBe(0);
  });

  test('модератор не може заблокувати адміна', async () => {
    const res = await request(app)
      .post(`/api/admin/users/${users.admin.id}/ban`)
      .set(auth(users.moderator));
    expect(res.status).toBe(403);
  });

  test('призначити модератора може лише адмін', async () => {
    const url = `/api/admin/users/${users.listener.id}/role`;
    expect(
      (await request(app).patch(url).set(auth(users.moderator)).send({ role: 'moderator' })).status,
    ).toBe(403);
    expect(
      (await request(app).patch(url).set(auth(users.admin)).send({ role: 'moderator' })).status,
    ).toBe(200);
  });
});
