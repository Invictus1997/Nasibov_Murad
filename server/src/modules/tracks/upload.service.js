import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import {
  UPLOAD_URL_TTL_SECONDS,
  deleteFile,
  getFileSize,
  makeKey,
  presignUpload,
  publicUrl,
  readFirstBytes,
} from '../../utils/storage.js';
import {
  DESCRIPTION_MAX,
  QUOTA_BYTES,
  TITLE_MAX,
  UPLOAD_TYPES,
  extensionOf,
  parseOwnKey,
} from './media.rules.js';
import { fetchTrackById } from './tracks.service.js';

const formatMb = (bytes) => `${(Math.max(0, bytes) / 1024 / 1024).toFixed(1)} МБ`;

function quotaError(free) {
  return httpError(422, 'QUOTA_EXCEEDED', `Недостатньо місця: вільно ${formatMb(free)}`);
}

// Крок 2 з ТЗ п. 4.1: перевіряємо файл і квоту, видаємо pre-signed URL для PUT напряму в R2.
export async function createUploadTarget(user, { type, filename, content_type, size_bytes }) {
  const rules = UPLOAD_TYPES[type];
  if (!rules) throw httpError(400, 'VALIDATION_ERROR', 'type має бути audio або cover');
  if (typeof filename !== 'string' || !filename.trim()) {
    throw httpError(400, 'VALIDATION_ERROR', 'Не вказано назву файлу');
  }

  const invalidCode = type === 'audio' ? 'INVALID_FILE_TYPE' : 'INVALID_COVER';
  const ext = extensionOf(filename);
  const format = rules.formats[ext];
  if (!format || !format.mime.includes(content_type)) {
    const message =
      type === 'audio'
        ? 'Підтримуються лише MP3, WAV, OGG і FLAC'
        : 'Обкладинка має бути JPG, PNG або WebP';
    throw httpError(422, invalidCode, message);
  }

  const size = Number(size_bytes);
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw httpError(400, 'VALIDATION_ERROR', 'Некоректний розмір файлу');
  }
  if (size > rules.maxBytes) {
    const message = type === 'audio' ? 'Файл більший за 200 МБ' : 'Обкладинка більша за 5 МБ';
    throw httpError(413, type === 'audio' ? 'FILE_TOO_LARGE' : 'INVALID_COVER', message);
  }

  // Обкладинки в квоту не входять (ТЗ п. 4.1)
  if (type === 'audio') {
    const free = QUOTA_BYTES - Number(user.quota_used_bytes);
    if (size > free) throw quotaError(free);
  }

  const key = makeKey(rules.prefix, user.id, ext);
  const upload_url = await presignUpload(key, content_type);
  return { upload_url, key, expires_in: UPLOAD_URL_TTL_SECONDS };
}

function validateMeta({ title, description, genre_id, duration_seconds }) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) throw httpError(400, 'VALIDATION_ERROR', 'Введіть назву треку');
  if (cleanTitle.length > TITLE_MAX) {
    throw httpError(400, 'VALIDATION_ERROR', `Назва не довша за ${TITLE_MAX} символів`);
  }

  let cleanDescription = null;
  if (description !== undefined && description !== null) {
    if (typeof description !== 'string') {
      throw httpError(400, 'VALIDATION_ERROR', 'Некоректний опис');
    }
    cleanDescription = description.trim() || null;
    if (cleanDescription && cleanDescription.length > DESCRIPTION_MAX) {
      throw httpError(400, 'VALIDATION_ERROR', `Опис не довший за ${DESCRIPTION_MAX} символів`);
    }
  }

  let genreId = null;
  if (genre_id !== undefined && genre_id !== null && genre_id !== '') {
    genreId = Number(genre_id);
    if (!Number.isInteger(genreId) || genreId <= 0) {
      throw httpError(400, 'VALIDATION_ERROR', 'Некоректний жанр');
    }
  }

  const duration = Math.round(Number(duration_seconds));
  if (!Number.isFinite(duration) || duration < 1 || duration > 24 * 60 * 60) {
    throw httpError(400, 'VALIDATION_ERROR', 'Не вдалося визначити тривалість треку');
  }

  return { title: cleanTitle, description: cleanDescription, genreId, duration };
}

// Файл у сховищі: є, потрібного розміру, з правильною сигнатурою. Інакше видаляємо його.
async function verifyStoredFile(key, type, ext) {
  const rules = UPLOAD_TYPES[type];
  const invalidCode = type === 'audio' ? 'INVALID_FILE_SIGNATURE' : 'INVALID_COVER';

  const size = await getFileSize(key);
  if (size === null) {
    const what = type === 'audio' ? 'Аудіофайл' : 'Обкладинку';
    throw httpError(
      422,
      type === 'audio' ? 'FILE_NOT_UPLOADED' : 'INVALID_COVER',
      `${what} не знайдено у сховищі. Спробуйте завантажити ще раз`,
    );
  }
  if (size <= 0 || size > rules.maxBytes) {
    await deleteFile(key);
    const message = type === 'audio' ? 'Файл більший за 200 МБ' : 'Обкладинка більша за 5 МБ';
    throw httpError(413, type === 'audio' ? 'FILE_TOO_LARGE' : 'INVALID_COVER', message);
  }

  const bytes = await readFirstBytes(key, 16);
  if (!rules.formats[ext].signature(bytes)) {
    await deleteFile(key);
    const message =
      type === 'audio'
        ? 'Файл пошкоджений або не є аудіо заявленого формату'
        : 'Файл обкладинки пошкоджений або не є зображенням';
    throw httpError(422, invalidCode, message);
  }

  return size;
}

// Крок 4 з ТЗ п. 4.1: звіряємо файл у R2, створюємо трек і збільшуємо квоту в одній транзакції.
export async function createTrack(user, body) {
  const meta = validateMeta(body);

  const audioExt = parseOwnKey(body.audio_key, 'audio', user.id);
  if (!audioExt) throw httpError(400, 'VALIDATION_ERROR', 'Некоректний ключ аудіофайлу');

  let coverExt = null;
  if (body.cover_key) {
    coverExt = parseOwnKey(body.cover_key, 'cover', user.id);
    if (!coverExt) throw httpError(400, 'VALIDATION_ERROR', 'Некоректний ключ обкладинки');
  }

  if (meta.genreId) {
    const genre = await pool.query('SELECT 1 FROM genres WHERE id = $1', [meta.genreId]);
    if (genre.rowCount === 0) throw httpError(400, 'VALIDATION_ERROR', 'Такого жанру немає');
  }

  const used = await pool.query('SELECT 1 FROM tracks WHERE audio_key = $1', [body.audio_key]);
  if (used.rowCount > 0) {
    throw httpError(409, 'TRACK_ALREADY_EXISTS', 'Цей файл уже опубліковано');
  }

  const sizeBytes = await verifyStoredFile(body.audio_key, 'audio', audioExt);
  // Якщо обкладинка погана, аудіо лишається в сховищі: клієнт може повторити з іншою обкладинкою.
  if (coverExt) await verifyStoredFile(body.cover_key, 'cover', coverExt);

  const client = await pool.connect();
  let trackId;
  try {
    await client.query('BEGIN');
    const quota = await client.query(
      'SELECT quota_used_bytes FROM users WHERE id = $1 FOR UPDATE',
      [user.id],
    );
    const free = QUOTA_BYTES - Number(quota.rows[0].quota_used_bytes);
    if (sizeBytes > free) {
      await client.query('ROLLBACK');
      await deleteFile(body.audio_key);
      if (body.cover_key) await deleteFile(body.cover_key);
      throw quotaError(free);
    }

    const inserted = await client.query(
      `INSERT INTO tracks
         (author_id, title, description, genre_id, cover_url, cover_key,
          audio_url, audio_key, size_bytes, duration_seconds)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        user.id,
        meta.title,
        meta.description,
        meta.genreId,
        body.cover_key ? publicUrl(body.cover_key) : null,
        body.cover_key || null,
        publicUrl(body.audio_key),
        body.audio_key,
        sizeBytes,
        meta.duration,
      ],
    );
    trackId = inserted.rows[0].id;

    await client.query(
      'UPDATE users SET quota_used_bytes = quota_used_bytes + $1, updated_at = NOW() WHERE id = $2',
      [sizeBytes, user.id],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return fetchTrackById({ trackId, currentUser: user });
}
