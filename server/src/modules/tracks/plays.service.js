import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { hashToken } from '../../utils/token.js';
import { findTrackRow } from './tracks.service.js';

// POST /api/tracks/:id/plays — зарахувати прослуховування (ТЗ 6.3).
// Плеєр викликає цей запит після 10 секунд безперервного відтворення (це перевіряє фронтенд).
// Захист від накрутки: від одного користувача (а для гостя — від однієї IP) на один трек
// зараховується не більше 1 прослуховування за 30 хвилин.
export async function recordPlay(trackId, user, ip) {
  const track = await findTrackRow(trackId);
  if (!track || track.status !== 'available') {
    throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
  }

  // IP не зберігаємо у відкритому вигляді, лише хеш (sha256)
  const ipHash = hashToken(ip || 'unknown');

  const recent = await pool.query(
    `SELECT 1 FROM plays
     WHERE track_id = $1
       AND played_at > NOW() - INTERVAL '30 minutes'
       AND ${user ? 'user_id = $2' : 'user_id IS NULL AND ip_hash = $2'}
     LIMIT 1`,
    [trackId, user ? user.id : ipHash],
  );

  if (recent.rowCount > 0) {
    return { counted: false, play_count: track.play_count };
  }

  // Запис у plays і +1 до лічильника — в одній транзакції
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO plays (track_id, user_id, ip_hash) VALUES ($1, $2, $3)', [
      trackId,
      user?.id || null,
      ipHash,
    ]);
    const updated = await client.query(
      'UPDATE tracks SET play_count = play_count + 1 WHERE id = $1 RETURNING play_count',
      [trackId],
    );
    await client.query('COMMIT');
    return { counted: true, play_count: updated.rows[0].play_count };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
