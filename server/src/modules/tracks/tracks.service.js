import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { publicUrl, deleteFile } from '../../utils/storage.js';
import { getPaging, pagedResult } from '../../utils/pagination.js';
import { trackColumns, TRACK_JOINS, TRACK_IS_PUBLIC, mapTrack } from './track.sql.js';

// GET /api/tracks — список з пагінацією, фільтром за жанром, пошуком і сортуванням
export async function fetchTracks({ query, currentUserId }) {
  const paging = getPaging(query);
  const conditions = [TRACK_IS_PUBLIC];
  const params = [];

  const genreId = parseInt(query.genre_id, 10);
  if (genreId) {
    // ?genre_id=abc просто ігноруємо, а не падаємо з помилкою БД
    params.push(genreId);
    conditions.push(`t.genre_id = $${params.length}`);
  }

  if (query.search && query.search.trim()) {
    params.push(`%${query.search.trim()}%`);
    conditions.push(`(t.title ILIKE $${params.length} OR t.description ILIKE $${params.length})`);
  }

  const where = `WHERE ${conditions.join(' AND ')}`;

  let orderBy = 'ORDER BY t.created_at DESC';
  if (query.sort === 'popular') orderBy = 'ORDER BY t.play_count DESC, t.created_at DESC';
  if (query.sort === 'likes') orderBy = 'ORDER BY t.like_count DESC, t.created_at DESC';

  const countResult = await pool.query(
    `SELECT COUNT(*) AS total FROM tracks t ${TRACK_JOINS} ${where}`,
    params,
  );
  const total = parseInt(countResult.rows[0].total, 10);

  // До фільтрів додаємо ще 3 параметри: id користувача, limit, offset
  const n = params.length;
  const result = await pool.query(
    `SELECT ${trackColumns(n + 1)}
     FROM tracks t ${TRACK_JOINS}
     ${where}
     ${orderBy}
     LIMIT $${n + 2} OFFSET $${n + 3}`,
    [...params, currentUserId, paging.limit, paging.offset],
  );

  return pagedResult(result.rows.map(mapTrack), total, paging);
}

// Читає трек з БД без перевірок доступу (null, якщо немає).
// Потрібен і тут, і в редагуванні/видаленні/прослуховуваннях.
export async function findTrackRow(trackId, currentUserId = null) {
  const result = await pool.query(
    `SELECT ${trackColumns(2)}, t.deleted_at, t.audio_key, t.cover_key
     FROM tracks t ${TRACK_JOINS}
     WHERE t.id = $1`,
    [trackId, currentUserId],
  );
  return result.rows[0] || null;
}

// GET /api/tracks/:id — деталі треку
export async function fetchTrackById({ trackId, currentUser }) {
  const row = await findTrackRow(trackId, currentUser?.id);

  if (!row || row.status === 'deleted') {
    throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
  }

  // Прихований трек (або трек заблокованого автора) бачать лише автор і модератори
  if (row.status === 'unavailable') {
    const isAuthor = currentUser && currentUser.id === row.author_id;
    const isStaff = currentUser && ['admin', 'moderator'].includes(currentUser.role);
    if (!isAuthor && !isStaff) {
      throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
    }
    // автору й модератору віддаємо audio_url, щоб вони могли послухати трек
    return { ...mapTrack({ ...row, status: 'available' }), status: row.status };
  }

  return mapTrack(row);
}

// Спільна перевірка для редагування і видалення: трек існує і належить користувачу
async function getOwnTrack(trackId, user) {
  const row = await findTrackRow(trackId);
  if (!row || row.deleted_at) {
    throw httpError(404, 'TRACK_NOT_FOUND', 'Трек не знайдено');
  }
  if (row.author_id !== user.id) {
    throw httpError(403, 'FORBIDDEN', 'Змінювати трек може лише його автор');
  }
  return row;
}

// PATCH /api/tracks/:id — змінити назву, опис, жанр, обкладинку (ТЗ 4.3).
// Аудіо змінити не можна. Кожне поле необов'язкове: чого немає в body, те не змінюємо.
export async function updateTrack(trackId, user, body) {
  const track = await getOwnTrack(trackId, user);
  const changes = {};

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 1 || title.length > 100) {
      throw httpError(400, 'VALIDATION_ERROR', 'Назва має містити від 1 до 100 символів');
    }
    changes.title = title;
  }

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== 'string') {
      throw httpError(400, 'VALIDATION_ERROR', 'Некоректний опис');
    }
    const description = body.description ? body.description.trim() : null;
    if (description && description.length > 1000) {
      throw httpError(400, 'VALIDATION_ERROR', 'Опис має бути до 1000 символів');
    }
    changes.description = description || null;
  }

  if (body.genre_id !== undefined) {
    if (body.genre_id !== null) {
      const genre = await pool.query('SELECT id FROM genres WHERE id = $1', [
        parseInt(body.genre_id, 10) || 0,
      ]);
      if (genre.rowCount === 0) {
        throw httpError(400, 'VALIDATION_ERROR', 'Такого жанру немає');
      }
    }
    changes.genre_id = body.genre_id === null ? null : parseInt(body.genre_id, 10);
  }

  // cover_key: немає -> без змін, null -> прибрати, рядок -> нова обкладинка
  if (body.cover_key !== undefined) {
    if (body.cover_key === null) {
      changes.cover_key = null;
      changes.cover_url = null;
    } else if (
      typeof body.cover_key === 'string' &&
      body.cover_key.startsWith(`covers/${user.id}/`)
    ) {
      changes.cover_key = body.cover_key;
      changes.cover_url = publicUrl(body.cover_key);
    } else {
      throw httpError(400, 'VALIDATION_ERROR', 'Некоректний ключ обкладинки');
    }
  }

  // Будуємо "SET title = $1, genre_id = $2 ..." лише з тих полів, що прийшли
  const columns = Object.keys(changes);
  if (columns.length > 0) {
    const setSql = columns.map((col, i) => `${col} = $${i + 1}`).join(', ');
    await pool.query(`UPDATE tracks SET ${setSql} WHERE id = $${columns.length + 1}`, [
      ...Object.values(changes),
      trackId,
    ]);
  }

  // Стара обкладинка більше не потрібна -> прибираємо файл з R2
  if (changes.cover_key !== undefined && track.cover_key && track.cover_key !== changes.cover_key) {
    await deleteFile(track.cover_key);
  }

  return fetchTrackById({ trackId, currentUser: user });
}

// DELETE /api/tracks/:id — м'яке видалення (ТЗ 4.3):
// deleted_at = NOW(), квота звільняється, аудіофайл одразу прибирається з R2.
export async function deleteTrack(trackId, user) {
  const track = await getOwnTrack(trackId, user);

  // Транзакція: або обидва UPDATE виконаються, або жоден (як TransactionScope у .NET)
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE tracks SET deleted_at = NOW() WHERE id = $1', [trackId]);
    await client.query(
      'UPDATE users SET quota_used_bytes = GREATEST(quota_used_bytes - $1, 0) WHERE id = $2',
      [track.size_bytes, user.id],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release(); // повертаємо з'єднання в пул
  }

  // Файл прибираємо вже після успішної транзакції
  await deleteFile(track.audio_key);
}

// Оцінка популярності (ТЗ 8.2): прослуховування за 30 днів + 3 × лайки
const RECENT_PLAYS_JOIN = `
  LEFT JOIN (
    SELECT track_id, COUNT(*) AS recent_plays
    FROM plays
    WHERE played_at > NOW() - INTERVAL '30 days'
    GROUP BY track_id
  ) rp ON rp.track_id = t.id`;
const POPULARITY_ORDER = 'COALESCE(rp.recent_plays, 0) + 3 * t.like_count DESC, t.created_at DESC';

// Публічні треки за популярністю з додатковими умовами.
// conditions використовують $2, $3…; $1 завжди id поточного користувача (для is_liked).
async function fetchRankedTracks({ conditions = [], params = [], currentUserId, paging }) {
  const where = [TRACK_IS_PUBLIC, ...conditions].join(' AND ');
  const all = [currentUserId, ...params];

  // $1 у COUNT не потрібен, але параметр передаємо той самий — тож явно вказуємо його тип
  const countResult = await pool.query(
    `SELECT COUNT(*) AS total FROM tracks t ${TRACK_JOINS}
     WHERE ${where} AND $1::uuid IS NOT DISTINCT FROM $1::uuid`,
    all,
  );
  const total = parseInt(countResult.rows[0].total, 10);

  const n = all.length;
  const result = await pool.query(
    `SELECT ${trackColumns(1)}
     FROM tracks t ${TRACK_JOINS} ${RECENT_PLAYS_JOIN}
     WHERE ${where}
     ORDER BY ${POPULARITY_ORDER}
     LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...all, paging.limit, paging.offset],
  );

  return pagedResult(result.rows.map(mapTrack), total, paging);
}

// GET /api/tracks/popular — популярні треки (ТЗ 8.2). При рівній оцінці — новіші вище.
export async function fetchPopularTracks({ query, currentUserId }) {
  return fetchRankedTracks({ currentUserId, paging: getPaging(query) });
}

const COLD_START_PLAYS = 5;

// GET /api/tracks/recommended — рекомендовані (ТЗ 8.2): треки з трьох жанрів, які користувач
// найчастіше слухав, без його власних і вже вподобаних. Гостям і тим, у кого менше
// 5 прослуховувань, — популярні (холодний старт). source підказує фронту, що саме прийшло.
export async function fetchRecommendedTracks({ query, currentUserId }) {
  const paging = getPaging(query);

  if (currentUserId) {
    const plays = await pool.query('SELECT COUNT(*) FROM plays WHERE user_id = $1', [
      currentUserId,
    ]);
    if (parseInt(plays.rows[0].count, 10) >= COLD_START_PLAYS) {
      const genres = await pool.query(
        `SELECT t.genre_id
         FROM plays p JOIN tracks t ON t.id = p.track_id
         WHERE p.user_id = $1 AND t.genre_id IS NOT NULL
         GROUP BY t.genre_id
         ORDER BY COUNT(*) DESC
         LIMIT 3`,
        [currentUserId],
      );
      const genreIds = genres.rows.map((row) => row.genre_id);
      if (genreIds.length) {
        const result = await fetchRankedTracks({
          conditions: [
            't.genre_id = ANY($2::int[])',
            't.author_id <> $1',
            'NOT EXISTS (SELECT 1 FROM likes lk WHERE lk.track_id = t.id AND lk.user_id = $1)',
          ],
          params: [genreIds],
          currentUserId,
          paging,
        });
        return { ...result, source: 'personal' };
      }
    }
  }

  const result = await fetchRankedTracks({ currentUserId, paging });
  return { ...result, source: 'popular' };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_EXCLUDED = 500;

// POST /api/tracks/autoplay — що грати, коли контекст закінчився (ТЗ 6.2): треки того ж жанру,
// що й останній зіграний, за популярністю; без уже зіграних у сесії і недоступних.
// Якщо жанру немає або підходящих треків немає — популярні.
export async function fetchAutoplayTracks({ body, currentUserId }) {
  const excluded = (Array.isArray(body.exclude_ids) ? body.exclude_ids : [])
    .filter((id) => typeof id === 'string' && UUID_RE.test(id))
    .slice(-MAX_EXCLUDED);
  const genreId = parseInt(body.genre_id, 10) || null;
  const paging = getPaging({ limit: body.limit || 10 });
  const notPlayed = 'NOT (t.id = ANY($2::uuid[]))';

  if (genreId) {
    const sameGenre = await fetchRankedTracks({
      conditions: [notPlayed, 't.genre_id = $3'],
      params: [excluded, genreId],
      currentUserId,
      paging,
    });
    if (sameGenre.items.length) return { items: sameGenre.items, source: 'genre' };
  }

  const popular = await fetchRankedTracks({
    conditions: [notPlayed],
    params: [excluded],
    currentUserId,
    paging,
  });
  return { items: popular.items, source: 'popular' };
}
