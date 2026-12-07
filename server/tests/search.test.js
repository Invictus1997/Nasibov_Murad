import request from 'supertest';
import { app } from '../src/app.js';
import { resetDb, createTrack, auth, pool } from './helpers.js';

// Популярні треки (ТЗ 8.2) і пошук (ТЗ 8.1)

let users;
let genreId;

beforeEach(async () => {
  ({ users, genreId } = await resetDb());
});

afterAll(() => pool.end());

async function addPlays(trackId, count, daysAgo = 0) {
  for (let i = 0; i < count; i += 1) {
    await pool.query(
      `INSERT INTO plays (track_id, played_at) VALUES ($1, NOW() - $2 * INTERVAL '1 day')`,
      [trackId, daysAgo],
    );
  }
}

async function setLikes(trackId, count) {
  await pool.query('UPDATE tracks SET like_count = $1 WHERE id = $2', [count, trackId]);
}

const titles = (res) => res.body.items.map((item) => item.title);

describe('GET /api/tracks/popular', () => {
  test('оцінка = прослуховування за 30 днів + 3 × лайки', async () => {
    const plays = await createTrack(users.author.id, { title: 'Plays' });
    const likes = await createTrack(users.author.id, { title: 'Likes' });
    const old = await createTrack(users.author.id, { title: 'Old plays' });
    await addPlays(plays, 5); // 5
    await setLikes(likes, 2); // 6
    await addPlays(old, 10, 40); // 0: старші за 30 днів не рахуються

    const res = await request(app).get('/api/tracks/popular');

    expect(res.status).toBe(200);
    expect(titles(res)).toEqual(['Likes', 'Plays', 'Old plays']);
    expect(res.body.pagination).toMatchObject({ page: 1, total: 3, hasMore: false });
  });

  test('не показує прихованих треків і заблокованих авторів', async () => {
    await createTrack(users.author.id, { title: 'Hidden', hidden: true });
    await createTrack(users.listener.id, { title: 'Banned author' });
    await pool.query('UPDATE users SET is_banned = true WHERE id = $1', [users.listener.id]);
    await createTrack(users.author.id, { title: 'Visible' });

    const res = await request(app).get('/api/tracks/popular');

    expect(titles(res)).toEqual(['Visible']);
  });

  test('з токеном заповнює is_liked', async () => {
    const trackId = await createTrack(users.author.id);
    await pool.query('INSERT INTO likes (user_id, track_id) VALUES ($1, $2)', [
      users.listener.id,
      trackId,
    ]);

    const res = await request(app).get('/api/tracks/popular').set(auth(users.listener));

    expect(res.body.items[0].is_liked).toBe(true);
  });
});

describe('GET /api/search', () => {
  test('запит коротший за 2 символи — 400', async () => {
    const res = await request(app).get('/api/search?q=a&type=tracks');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('невідомий type — 400', async () => {
    const res = await request(app).get('/api/search?q=rock&type=albums');
    expect(res.status).toBe(400);
  });

  test('треки: назва, опис, жанр, автор; без урахування регістру й частковий збіг', async () => {
    const byTitle = await createTrack(users.author.id, { title: 'Iron Man' });
    const byDescription = await createTrack(users.author.id, { title: 'Second' });
    await pool.query("UPDATE tracks SET description = 'about an IRON horse' WHERE id = $1", [
      byDescription,
    ]);
    const byGenre = await createTrack(users.author.id, { title: 'Third' });
    await pool.query('UPDATE tracks SET genre_id = $1 WHERE id = $2', [genreId, byGenre]);
    await createTrack(users.author.id, { title: 'Nothing here' });

    const iron = await request(app).get('/api/search?q=iRo&type=tracks');
    expect(iron.status).toBe(200);
    expect(titles(iron)).toEqual(['Iron Man', 'Second']);
    expect(iron.body.items[0].id).toBe(byTitle);

    const rock = await request(app).get('/api/search?q=roc&type=tracks');
    expect(titles(rock)).toEqual(['Third']);

    const author = await request(app).get('/api/search?q=autho&type=tracks');
    expect(author.body.pagination.total).toBe(4);
  });

  test('треки: прибирає видалені, приховані й треки заблокованих', async () => {
    await createTrack(users.author.id, { title: 'Song hidden', hidden: true });
    const deleted = await createTrack(users.author.id, { title: 'Song deleted' });
    await pool.query('UPDATE tracks SET deleted_at = NOW() WHERE id = $1', [deleted]);
    await createTrack(users.listener.id, { title: 'Song banned' });
    await pool.query('UPDATE users SET is_banned = true WHERE id = $1', [users.listener.id]);
    await createTrack(users.author.id, { title: 'Song ok' });

    const res = await request(app).get('/api/search?q=song&type=tracks');

    expect(titles(res)).toEqual(['Song ok']);
  });

  test('% і _ у запиті шукаються як звичайні символи', async () => {
    await createTrack(users.author.id, { title: '100% Metal' });
    await createTrack(users.author.id, { title: '100 Metal' });

    const res = await request(app).get(`/api/search?q=${encodeURIComponent('0%')}&type=tracks`);

    expect(titles(res)).toEqual(['100% Metal']);
  });

  test('користувачі: username і display_name, без заблокованих і видалених', async () => {
    await pool.query("UPDATE users SET display_name = 'Ozzy Osbourne' WHERE id = $1", [
      users.author.id,
    ]);
    await pool.query("UPDATE users SET display_name = 'Ozzy Fan', is_banned = true WHERE id = $1", [
      users.listener.id,
    ]);

    const res = await request(app).get('/api/search?q=ozz&type=users');

    expect(res.body.items).toEqual([
      expect.objectContaining({ username: 'author', display_name: 'Ozzy Osbourne' }),
    ]);
    expect(res.body.items[0]).not.toHaveProperty('email');
  });

  test('плейлисти: лише публічні', async () => {
    for (const [title, isPrivate, hidden] of [
      ['Road trip', false, false],
      ['Road private', true, false],
      ['Road hidden', false, true],
    ]) {
      await pool.query(
        'INSERT INTO playlists (owner_id, title, is_private, is_hidden) VALUES ($1, $2, $3, $4)',
        [users.author.id, title, isPrivate, hidden],
      );
    }

    const res = await request(app).get('/api/search?q=road&type=playlists');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      expect.objectContaining({
        title: 'Road trip',
        track_count: 0,
        owner: expect.objectContaining({ username: 'author' }),
      }),
    ]);
  });

  test('пагінація: page і hasMore', async () => {
    for (let i = 0; i < 3; i += 1) await createTrack(users.author.id, { title: `Page ${i}` });

    const res = await request(app).get('/api/search?q=page&type=tracks&limit=2');

    expect(res.body.items).toHaveLength(2);
    expect(res.body.pagination).toMatchObject({ total: 3, totalPages: 2, hasMore: true });
  });
});
