import { jest } from '@jest/globals';
import request from 'supertest';

// Завантаження треку (ТЗ 4.1–4.2). Сховища в тестах немає, тому підміняємо utils/storage.js:
// files — це «вміст R2»: ключ -> { size, bytes }.
const files = new Map();
const deleted = [];

jest.unstable_mockModule('../src/utils/storage.js', () => ({
  UPLOAD_URL_TTL_SECONDS: 600,
  IMAGE_TYPES: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  MAX_IMAGE_BYTES: 5 * 1024 * 1024,
  makeKey: (folder, ownerId, ext) => `${folder}/${ownerId}/${crypto.randomUUID()}.${ext}`,
  presignUpload: async (key) => `http://storage.test/media/${key}?signed`,
  publicUrl: (key) => `http://storage.test/media/${key}`,
  deleteFile: async (key) => {
    deleted.push(key);
    files.delete(key);
  },
  getFileSize: async (key) => (files.has(key) ? files.get(key).size : null),
  readFirstBytes: async (key) => files.get(key).bytes,
  listFiles: async function* () {},
}));

const { app } = await import('../src/app.js');
const { resetDb, auth, getQuota, pool } = await import('./helpers.js');

const MB = 1024 * 1024;
const MP3 = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); // ID3
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
const ZIP = Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

let users;
let genreId;

beforeEach(async () => {
  ({ users, genreId } = await resetDb());
  files.clear();
  deleted.length = 0;
});

afterAll(() => pool.end());

const uploadUrl = (user, body) =>
  request(app).post('/api/tracks/upload-url').set(auth(user)).send(body);

const audioBody = (size = 5 * MB) => ({
  type: 'audio',
  filename: 'song.mp3',
  content_type: 'audio/mpeg',
  size_bytes: size,
});

// Повний шлях клієнта: отримати ключ, «покласти» файл у сховище, підтвердити
async function upload(user, { size = 5 * MB, bytes = MP3, cover, ...meta } = {}) {
  const target = await uploadUrl(user, audioBody(size));
  files.set(target.body.key, { size, bytes });
  return request(app)
    .post('/api/tracks')
    .set(auth(user))
    .send({
      title: 'Paranoid',
      duration_seconds: 172,
      audio_key: target.body.key,
      ...meta,
      ...cover,
    });
}

describe('POST /api/tracks/upload-url', () => {
  test('видає pre-signed URL і ключ у папці користувача', async () => {
    const res = await uploadUrl(users.author, audioBody());

    expect(res.status).toBe(200);
    expect(res.body.key).toMatch(new RegExp(`^audio/${users.author.id}/[0-9a-f-]{36}\\.mp3$`));
    expect(res.body.upload_url).toContain(res.body.key);
    expect(res.body.expires_in).toBe(600);
  });

  test('гостю — 401', async () => {
    const res = await request(app).post('/api/tracks/upload-url').send(audioBody());
    expect(res.status).toBe(401);
  });

  test.each([
    [{ filename: 'virus.exe' }, 422, 'INVALID_FILE_TYPE'],
    [{ content_type: 'video/mp4' }, 422, 'INVALID_FILE_TYPE'],
    [{ size_bytes: 201 * MB }, 413, 'FILE_TOO_LARGE'],
    [{ size_bytes: 0 }, 400, 'VALIDATION_ERROR'],
    [{ type: 'video' }, 400, 'VALIDATION_ERROR'],
  ])('відхиляє некоректний файл %o', async (override, status, code) => {
    const res = await uploadUrl(users.author, { ...audioBody(), ...override });
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  test('обкладинка більша за 5 МБ — INVALID_COVER', async () => {
    const res = await uploadUrl(users.author, {
      type: 'cover',
      filename: 'c.png',
      content_type: 'image/png',
      size_bytes: 6 * MB,
    });
    expect(res.body.error.code).toBe('INVALID_COVER');
  });

  test('не видає URL, якщо файл не влазить у квоту 2 ГБ', async () => {
    await pool.query('UPDATE users SET quota_used_bytes = $1 WHERE id = $2', [
      2047 * MB,
      users.author.id,
    ]);
    const res = await uploadUrl(users.author, audioBody(2 * MB));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('QUOTA_EXCEEDED');
  });
});

describe('POST /api/tracks', () => {
  test('створює трек і збільшує квоту на фактичний розмір файлу', async () => {
    const res = await upload(users.author, { size: 5 * MB, genre_id: genreId });

    expect(res.status).toBe(201);
    expect(res.body.track).toMatchObject({
      title: 'Paranoid',
      duration_seconds: 172,
      genre: { id: genreId, name: 'Rock' },
      author: { id: users.author.id },
    });
    expect(res.body.track.audio_url).toMatch(/^http:\/\/storage\.test\/media\/audio\//);
    expect(await getQuota(users.author.id)).toBe(5 * MB);
  });

  test('з обкладинкою зберігає cover_url, обкладинка не входить у квоту', async () => {
    const cover = await uploadUrl(users.author, {
      type: 'cover',
      filename: 'c.png',
      content_type: 'image/png',
      size_bytes: 1000,
    });
    files.set(cover.body.key, { size: 1000, bytes: PNG });

    const res = await upload(users.author, { size: MB, cover: { cover_key: cover.body.key } });

    expect(res.status).toBe(201);
    expect(res.body.track.cover_url).toBe(`http://storage.test/media/${cover.body.key}`);
    expect(await getQuota(users.author.id)).toBe(MB);
  });

  test('файл не того формату видаляється, трек не створюється', async () => {
    const res = await upload(users.author, { bytes: ZIP });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_FILE_SIGNATURE');
    expect(deleted).toHaveLength(1);
    expect(await getQuota(users.author.id)).toBe(0);
  });

  test('файл, якого немає у сховищі — 422', async () => {
    const target = await uploadUrl(users.author, audioBody());
    const res = await request(app)
      .post('/api/tracks')
      .set(auth(users.author))
      .send({ title: 'X', duration_seconds: 10, audio_key: target.body.key });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FILE_NOT_UPLOADED');
  });

  test('чужий ключ опублікувати не можна', async () => {
    const target = await uploadUrl(users.author, audioBody());
    files.set(target.body.key, { size: MB, bytes: MP3 });

    const res = await request(app)
      .post('/api/tracks')
      .set(auth(users.listener))
      .send({ title: 'Stolen', duration_seconds: 10, audio_key: target.body.key });

    expect(res.status).toBe(400);
    expect(await getQuota(users.listener.id)).toBe(0);
  });

  test('той самий файл двічі не публікується', async () => {
    const target = await uploadUrl(users.author, audioBody());
    files.set(target.body.key, { size: MB, bytes: MP3 });
    const body = { title: 'Once', duration_seconds: 10, audio_key: target.body.key };

    await request(app).post('/api/tracks').set(auth(users.author)).send(body);
    const again = await request(app).post('/api/tracks').set(auth(users.author)).send(body);

    expect(again.status).toBe(409);
    expect(await getQuota(users.author.id)).toBe(MB);
  });

  test('квоту рахує за реальним розміром у сховищі: переповнення — файл видаляється', async () => {
    await pool.query('UPDATE users SET quota_used_bytes = $1 WHERE id = $2', [
      2040 * MB,
      users.author.id,
    ]);
    // Клієнт заявив 1 МБ, а поклав 100 МБ
    const target = await uploadUrl(users.author, audioBody(MB));
    files.set(target.body.key, { size: 100 * MB, bytes: MP3 });

    const res = await request(app)
      .post('/api/tracks')
      .set(auth(users.author))
      .send({ title: 'Big', duration_seconds: 10, audio_key: target.body.key });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('QUOTA_EXCEEDED');
    expect(deleted).toContain(target.body.key);
    expect(await getQuota(users.author.id)).toBe(2040 * MB);
  });

  test.each([
    [{ title: '' }],
    [{ title: 'x'.repeat(101) }],
    [{ description: 'x'.repeat(1001) }],
    [{ duration_seconds: 0 }],
    [{ genre_id: 9999 }],
  ])('валідація метаданих %o — 400', async (meta) => {
    const res = await upload(users.author, meta);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
