import request from 'supertest';
import { app } from '../src/app.js';
import { resetDb, createTrack, auth, pool } from './helpers.js';

// Рекомендації (ТЗ 8.2) і автовідтворення (ТЗ 6.2), картка 3.5

let users;
let genres;

beforeEach(async () => {
  const db = await resetDb();
  users = db.users;
  const more = await pool.query(
    "INSERT INTO genres (name) VALUES ('Jazz'), ('Pop'), ('Folk'), ('Metal') RETURNING id, name",
  );
  genres = { Rock: db.genreId, ...Object.fromEntries(more.rows.map((g) => [g.name, g.id])) };
});

afterAll(() => pool.end());

async function track(title, genre, { author = users.author, likes = 0 } = {}) {
  const id = await createTrack(author.id, { title });
  await pool.query('UPDATE tracks SET genre_id = $1, like_count = $2 WHERE id = $3', [
    genre ? genres[genre] : null,
    likes,
    id,
  ]);
  return id;
}

async function listen(user, trackId, times = 1) {
  for (let i = 0; i < times; i += 1) {
    await pool.query('INSERT INTO plays (track_id, user_id) VALUES ($1, $2)', [trackId, user.id]);
  }
}

const titles = (res) => res.body.items.map((item) => item.title);

describe('GET /api/tracks/recommended', () => {
  test('гостю — популярні (холодний старт)', async () => {
    await track('A', 'Rock', { likes: 1 });
    await track('B', 'Jazz', { likes: 5 });

    const res = await request(app).get('/api/tracks/recommended');

    expect(res.status).toBe(200);
    expect(res.body.source).toBe('popular');
    expect(titles(res)).toEqual(['B', 'A']);
  });

  test('менше 5 прослуховувань — теж популярні', async () => {
    const rock = await track('Rock 1', 'Rock');
    await listen(users.listener, rock, 4);

    const res = await request(app).get('/api/tracks/recommended').set(auth(users.listener));

    expect(res.body.source).toBe('popular');
  });

  test('три улюблені жанри, без власних і вже вподобаних треків', async () => {
    const rock = await track('Rock heard', 'Rock');
    const jazz = await track('Jazz heard', 'Jazz');
    const pop = await track('Pop heard', 'Pop');
    const folk = await track('Folk heard', 'Folk');
    await listen(users.listener, rock, 5);
    await listen(users.listener, jazz, 4);
    await listen(users.listener, pop, 3);
    await listen(users.listener, folk, 1); // четвертий жанр — не входить

    await track('Rock new', 'Rock', { likes: 2 });
    await track('Jazz new', 'Jazz', { likes: 1 });
    await track('Folk new', 'Folk', { likes: 9 });
    await track('Own rock', 'Rock', { author: users.listener, likes: 9 });
    const liked = await track('Liked rock', 'Rock', { likes: 9 });
    await pool.query('INSERT INTO likes (user_id, track_id) VALUES ($1, $2)', [
      users.listener.id,
      liked,
    ]);

    const res = await request(app).get('/api/tracks/recommended').set(auth(users.listener));

    expect(res.body.source).toBe('personal');
    // оцінка: Rock new 3×2=6, Rock heard 5, Jazz heard 4, Jazz new 3, Pop heard 3 (новіший вище)
    expect(titles(res)).toEqual(['Rock new', 'Rock heard', 'Jazz heard', 'Jazz new', 'Pop heard']);
  });
});

describe('POST /api/tracks/autoplay', () => {
  test('той самий жанр за популярністю, без уже зіграних', async () => {
    const played = await track('Rock played', 'Rock', { likes: 9 });
    await track('Rock low', 'Rock', { likes: 1 });
    await track('Rock top', 'Rock', { likes: 5 });
    await track('Jazz', 'Jazz', { likes: 20 });

    const res = await request(app)
      .post('/api/tracks/autoplay')
      .send({ genre_id: genres.Rock, exclude_ids: [played] });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe('genre');
    expect(titles(res)).toEqual(['Rock top', 'Rock low']);
  });

  test('жанр вичерпано — популярні з інших жанрів', async () => {
    const only = await track('Rock only', 'Rock');
    await track('Jazz', 'Jazz', { likes: 3 });

    const res = await request(app)
      .post('/api/tracks/autoplay')
      .send({ genre_id: genres.Rock, exclude_ids: [only] });

    expect(res.body.source).toBe('popular');
    expect(titles(res)).toEqual(['Jazz']);
  });

  test('без жанру — популярні; недоступні треки не потрапляють', async () => {
    await track('No genre', null, { likes: 1 });
    const hidden = await createTrack(users.author.id, { title: 'Hidden', hidden: true });
    await pool.query('UPDATE tracks SET like_count = 50 WHERE id = $1', [hidden]);

    const res = await request(app)
      .post('/api/tracks/autoplay')
      .send({ exclude_ids: ['bad-id'] });

    expect(titles(res)).toEqual(['No genre']);
  });

  test('усе вже зіграно — порожній список', async () => {
    const id = await track('Only', 'Rock');
    const res = await request(app)
      .post('/api/tracks/autoplay')
      .send({ genre_id: genres.Rock, exclude_ids: [id] });

    expect(res.body.items).toEqual([]);
  });
});
