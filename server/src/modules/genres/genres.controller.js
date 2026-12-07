import { pool } from '../../config/db.js';

export async function getGenres(req, res, next) {
  try {
    const result = await pool.query('SELECT id, name FROM genres ORDER BY name ASC');
    return res.json({
      genres: result.rows,
    });
  } catch (err) {
    next(err);
  }
}
