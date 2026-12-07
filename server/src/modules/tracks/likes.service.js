import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { findTrackRow } from './tracks.service.js';

// Лайк = збереження (ТЗ 7). Повторний лайк чи повторне зняття — не помилка,
// просто повертаємо поточний стан. Запис у likes і like_count ± 1 — в одній транзакції.

async function changeLike(trackId, user, liked) {
  const track = await findTrackRow(trackId);
  if (!track) throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
  // Лайкнути можна лише доступний трек. Зняти лайк можна з будь-якого,
  // щоб прибрати з «Лайків» видалений чи недоступний трек.
  if (liked && track.status !== 'available') {
    throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const changed = liked
      ? await client.query(
          `INSERT INTO likes (user_id, track_id) VALUES ($1, $2)
           ON CONFLICT (user_id, track_id) DO NOTHING`,
          [user.id, trackId],
        )
      : await client.query('DELETE FROM likes WHERE user_id = $1 AND track_id = $2', [
          user.id,
          trackId,
        ]);

    // Лічильник міняємо лише тоді, коли лайк справді з'явився або зник
    const delta = changed.rowCount ? (liked ? 1 : -1) : 0;
    const result = await client.query(
      `UPDATE tracks SET like_count = GREATEST(0, like_count + $1)
       WHERE id = $2 RETURNING like_count`,
      [delta, trackId],
    );
    await client.query('COMMIT');
    return { liked, like_count: result.rows[0].like_count };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// POST /api/tracks/:id/like
export const likeTrack = (trackId, user) => changeLike(trackId, user, true);

// DELETE /api/tracks/:id/like
export const unlikeTrack = (trackId, user) => changeLike(trackId, user, false);
