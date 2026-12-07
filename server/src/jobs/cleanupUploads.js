import { pool } from '../config/db.js';
import { deleteFile, listFiles } from '../utils/storage.js';

// ТЗ п. 4.1: файли, для яких за 24 години не створено запис у БД, видаляються.
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RUN_EVERY_MS = 60 * 60 * 1000;
const PREFIXES = ['audio/', 'covers/', 'avatars/'];

async function isReferenced(key) {
  const res = await pool.query(
    `SELECT 1 FROM tracks WHERE audio_key = $1 OR cover_key = $1
     UNION ALL
     SELECT 1 FROM users WHERE avatar_key = $1
     LIMIT 1`,
    [key],
  );
  return res.rowCount > 0;
}

export async function cleanupAbandonedUploads(now = Date.now()) {
  let removed = 0;
  for (const prefix of PREFIXES) {
    for await (const file of listFiles(prefix)) {
      if (now - new Date(file.LastModified).getTime() < MAX_AGE_MS) continue;
      if (await isReferenced(file.Key)) continue;
      await deleteFile(file.Key);
      removed += 1;
    }
  }
  if (removed) console.log(`[cleanup] Видалено незавершених завантажень: ${removed}`);
  return removed;
}

export function scheduleUploadCleanup() {
  const run = () =>
    cleanupAbandonedUploads().catch((err) => console.error('[cleanup] Помилка:', err.message));
  setTimeout(run, 30 * 1000);
  return setInterval(run, RUN_EVERY_MS);
}
