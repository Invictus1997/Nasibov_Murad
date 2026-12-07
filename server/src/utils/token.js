import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'dev-access-secret-fallback-minimum-32-chars';
const REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-fallback-minimum-32-chars';
const ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

export function generateAccessToken(payload) {
  return jwt.sign(
    {
      id: payload.id,
      username: payload.username,
      role: payload.role,
    },
    ACCESS_SECRET,
    { expiresIn: ACCESS_EXPIRES_IN },
  );
}

export function generateRefreshToken(payload) {
  return jwt.sign(
    {
      id: payload.id,
      token_id: crypto.randomUUID(),
    },
    REFRESH_SECRET,
    { expiresIn: REFRESH_EXPIRES_IN },
  );
}

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, ACCESS_SECRET);
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token) {
  try {
    return jwt.verify(token, REFRESH_SECRET);
  } catch {
    return null;
  }
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
