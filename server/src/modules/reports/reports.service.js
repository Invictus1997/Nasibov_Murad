import { pool } from '../../config/db.js';
import { httpError } from '../../utils/httpError.js';
import { getPaging, pagedResult } from '../../utils/pagination.js';

// Скарги на треки і плейлисти (ТЗ 3.5, 7). Значення збігаються з enum-ами в БД.
const TARGET_TYPES = ['track', 'playlist'];
const REASONS = ['spam', 'copyright', 'offensive', 'other'];
const STATUSES = ['open', 'resolved', 'rejected'];

// Перевіряємо, що об'єкт скарги існує і не видалений
async function targetExists(type, id) {
  const table = type === 'track' ? 'tracks' : 'playlists';
  const result = await pool.query(`SELECT 1 FROM ${table} WHERE id = $1 AND deleted_at IS NULL`, [
    id,
  ]);
  return result.rowCount > 0;
}

// POST /api/reports { target_type, target_id, reason, comment? }
export async function createReport(user, body) {
  const { target_type, target_id, reason } = body;
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';

  if (!TARGET_TYPES.includes(target_type)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Скаржитися можна лише на трек або плейлист');
  }
  if (!REASONS.includes(reason)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Оберіть причину скарги');
  }
  if (comment.length > 1000) {
    throw httpError(400, 'VALIDATION_ERROR', 'Коментар має бути до 1000 символів');
  }
  if (!target_id || !(await targetExists(target_type, target_id))) {
    throw httpError(404, 'NOT_FOUND', "Об'єкт скарги не знайдено");
  }

  try {
    const result = await pool.query(
      `INSERT INTO reports (reporter_id, target_type, target_id, reason, comment)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, target_type, target_id, reason, comment, status, created_at`,
      [user.id, target_type, target_id, reason, comment || null],
    );
    return result.rows[0];
  } catch (err) {
    // 23505: унікальний ключ (reporter_id, target_type, target_id) — повторна скарга
    if (err.code === '23505') {
      throw httpError(409, 'REPORT_EXISTS', "Ви вже поскаржилися на цей об'єкт");
    }
    throw err;
  }
}

// GET /api/admin/reports?status=open — список для модератора, спочатку нові
export async function listReports(query) {
  const paging = getPaging(query);
  const params = [];
  let where = '';
  if (query.status) {
    if (!STATUSES.includes(query.status)) {
      throw httpError(400, 'VALIDATION_ERROR', 'Некоректний статус');
    }
    params.push(query.status);
    where = 'WHERE r.status = $1';
  }

  const count = await pool.query(`SELECT COUNT(*) FROM reports r ${where}`, params);

  // Назву об'єкта беремо з tracks або playlists залежно від target_type
  const n = params.length;
  const result = await pool.query(
    `SELECT r.id, r.target_type, r.target_id, r.reason, r.comment, r.status, r.created_at,
            reporter.username AS reporter_username,
            resolver.username AS resolved_by_username,
            COALESCE(t.title, p.title) AS target_title,
            COALESCE(t.is_hidden, p.is_hidden) AS target_is_hidden
     FROM reports r
     JOIN users reporter ON reporter.id = r.reporter_id
     LEFT JOIN users resolver ON resolver.id = r.resolved_by
     LEFT JOIN tracks t ON r.target_type = 'track' AND t.id = r.target_id
     LEFT JOIN playlists p ON r.target_type = 'playlist' AND p.id = r.target_id
     ${where}
     ORDER BY r.created_at DESC
     LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, paging.limit, paging.offset],
  );

  return pagedResult(result.rows, parseInt(count.rows[0].count, 10), paging);
}

// PATCH /api/admin/reports/:id { status: 'resolved' | 'rejected' } — закрити скаргу
export async function closeReport(moderator, reportId, status) {
  if (!['resolved', 'rejected'].includes(status)) {
    throw httpError(400, 'VALIDATION_ERROR', "Статус може бути 'resolved' або 'rejected'");
  }
  const result = await pool.query(
    `UPDATE reports SET status = $1, resolved_by = $2 WHERE id = $3
     RETURNING id, target_type, target_id, reason, comment, status, created_at`,
    [status, moderator.id, reportId],
  );
  if (result.rowCount === 0) {
    throw httpError(404, 'REPORT_NOT_FOUND', 'Скаргу не знайдено');
  }
  return result.rows[0];
}
