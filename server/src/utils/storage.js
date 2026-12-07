// Робота з файловим сховищем Cloudflare R2 (воно сумісне з Amazon S3 API).
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

function createClient(endpoint) {
  return new S3Client({
    endpoint,
    region: process.env.S3_REGION || 'auto',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    // Нові версії AWS SDK додають у pre-signed URL контрольну суму CRC32 порожнього тіла,
    // і завантаження з браузера в R2 падає. Рахуємо checksum лише там, де це обов'язково.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY || 'dev',
      secretAccessKey: process.env.S3_SECRET_KEY || 'dev',
    },
  });
}

const s3 = createClient(process.env.S3_ENDPOINT);
// Сервер ходить у сховище за внутрішньою адресою (у Docker це http://rustfs:9000),
// а браузер — за публічною (http://localhost:9000). Підпис URL залежить від хоста,
// тому pre-signed URL підписуємо клієнтом із публічною адресою. На R2 обидві однакові.
const publicS3 = process.env.S3_PUBLIC_ENDPOINT ? createClient(process.env.S3_PUBLIC_ENDPOINT) : s3;

const BUCKET = process.env.S3_BUCKET || 'media';

// Картинки (аватар, обкладинка): JPG, PNG, WebP до 5 МБ (ТЗ 2.2 і 4.1)
export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Публічне посилання на файл, яке зберігаємо в БД (avatar_url, cover_url).
export function publicUrl(key) {
  return `${(process.env.MEDIA_PUBLIC_URL || '').replace(/\/+$/, '')}/${key}`;
}

// Унікальний ключ файлу, напр. avatars/<userId>/<uuid>.png
export function makeKey(folder, ownerId, extension) {
  return `${folder}/${ownerId}/${crypto.randomUUID()}.${extension}`;
}

export const UPLOAD_URL_TTL_SECONDS = 600;

// Pre-signed URL: тимчасове посилання (10 хв), за яким браузер сам кладе файл у R2.
// Так файли не проходять через наш сервер.
export async function presignUpload(key, contentType) {
  const command = new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType });
  return getSignedUrl(publicS3, command, { expiresIn: UPLOAD_URL_TTL_SECONDS });
}

// Видалення файлу. Якщо R2 недоступне, лише пишемо в лог, щоб не зламати основну дію.
// У тестах нічого не видаляємо (там немає R2).
export async function deleteFile(key) {
  if (!key || process.env.NODE_ENV === 'test') return;
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  } catch (err) {
    console.error(`[storage] не вдалося видалити ${key}:`, err.message);
  }
}

// Розмір файлу у сховищі або null, якщо файлу немає (перевірка завантаження, ТЗ 4.1)
export async function getFileSize(key) {
  try {
    const res = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return Number(res.ContentLength);
  } catch (err) {
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}

// Перші байти файлу, щоб перевірити сигнатуру формату (ТЗ 4.2)
export async function readFirstBytes(key, count = 16) {
  const res = await s3.send(
    new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: `bytes=0-${count - 1}` }),
  );
  return Buffer.from(await res.Body.transformToByteArray());
}

// Усі файли з префіксом, напр. 'audio/' (для фонового прибирання)
export async function* listFiles(prefix) {
  let token;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    for (const obj of res.Contents || []) yield obj;
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
}
