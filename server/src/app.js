import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import authRoutes from './modules/auth/auth.routes.js';
import genresRoutes from './modules/genres/genres.routes.js';
import tracksRoutes from './modules/tracks/tracks.routes.js';
import { usersRouter, meRouter } from './modules/users/users.routes.js';
import playlistsRoutes from './modules/playlists/playlists.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import searchRoutes from './modules/search/search.routes.js';
import { apiLimiter } from './middlewares/rateLimit.middleware.js';

dotenv.config();

export const app = express();

// Скільки проксі стоїть перед сервером: 1 у Docker/Render; 2, коли фронт на Vercel проксує /api
// (Vercel -> Render). Від цього залежить req.ip для rate limit і ліміту прослуховувань гостя.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS) || 1);

app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  }),
);

app.use(express.json());
app.use(cookieParser());
// Healthcheck endpoint
app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.use('/api', apiLimiter);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/genres', genresRoutes);
app.use('/api/tracks', tracksRoutes);
app.use('/api/users', usersRouter);
app.use('/api/me', meRouter);
app.use('/api/playlists', playlistsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/search', searchRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Маршрут не знайдено',
    },
  });
});

// Centralized Error handler
app.use((err, req, res, next) => {
  // Postgres кидає код 22P02, якщо в URL прийшов не UUID (напр. /tracks/abc) -> це 404, а не 500
  if (err.code === '22P02') {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Не знайдено' } });
  }
  const status = err.status || 500;
  if (status >= 500) console.error('[Error]', err); // 4xx — це помилки клієнта, не засмічуємо лог
  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: err.message || 'Сталася внутрішня помилка сервера',
      ...(status < 500 && err.details && { details: err.details }),
      ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
    },
  });
});
