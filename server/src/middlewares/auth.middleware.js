import { verifyAccessToken } from '../utils/token.js';
import { pool } from '../config/db.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Необхідна авторизація. Токен відсутній',
        },
      });
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyAccessToken(token);

    if (!decoded) {
      return res.status(401).json({
        error: {
          code: 'INVALID_TOKEN',
          message: 'Недійсний або прострочений токен доступу',
        },
      });
    }

    // Verify user in DB to reflect real-time role and ban status
    const result = await pool.query(
      `SELECT id, email, username, display_name, role, is_banned, deleted_at, avatar_url, quota_used_bytes
       FROM users
       WHERE id = $1`,
      [decoded.id],
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        error: {
          code: 'USER_NOT_FOUND',
          message: 'Користувача не знайдено',
        },
      });
    }

    const user = result.rows[0];

    if (user.deleted_at) {
      return res.status(401).json({
        error: {
          code: 'ACCOUNT_DELETED',
          message: 'Акаунт було видалено',
        },
      });
    }

    if (user.is_banned) {
      return res.status(403).json({
        error: {
          code: 'ACCOUNT_BANNED',
          message: 'Ваш акаунт заблоковано модератором',
        },
      });
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Необхідна авторизація',
        },
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Недостатньо прав для виконання цієї дії',
        },
      });
    }

    next();
  };
}

export async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      req.user = null;
      return next();
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyAccessToken(token);
    if (!decoded) {
      req.user = null;
      return next();
    }

    const result = await pool.query(
      `SELECT id, email, username, display_name, role, is_banned, deleted_at, avatar_url, quota_used_bytes
       FROM users
       WHERE id = $1 AND deleted_at IS NULL AND is_banned = false`,
      [decoded.id],
    );

    req.user = result.rowCount > 0 ? result.rows[0] : null;
    next();
  } catch {
    req.user = null;
    next();
  }
}
