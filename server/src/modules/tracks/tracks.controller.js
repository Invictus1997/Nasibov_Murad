import { asyncHandler } from '../../utils/httpError.js';
import {
  fetchTracks,
  fetchPopularTracks,
  fetchRecommendedTracks,
  fetchAutoplayTracks,
  fetchTrackById,
  updateTrack,
  deleteTrack,
} from './tracks.service.js';
import { recordPlay } from './plays.service.js';
import { likeTrack, unlikeTrack } from './likes.service.js';
import { createTrack, createUploadTarget } from './upload.service.js';

// Контролер лише бере дані із запиту (req) і віддає відповідь (res).
// Уся логіка — в tracks.service.js. Помилки asyncHandler передає в обробник в app.js.

// GET /api/tracks
export const listTracks = asyncHandler(async (req, res) => {
  res.json(await fetchTracks({ query: req.query, currentUserId: req.user?.id || null }));
});

// GET /api/tracks/popular — оцінка за ТЗ 8.2
export const listPopularTracks = asyncHandler(async (req, res) => {
  res.json(await fetchPopularTracks({ query: req.query, currentUserId: req.user?.id || null }));
});

// GET /api/tracks/recommended — рекомендації за ТЗ 8.2 (для гостей — популярні)
export const listRecommendedTracks = asyncHandler(async (req, res) => {
  res.json(await fetchRecommendedTracks({ query: req.query, currentUserId: req.user?.id || null }));
});

// POST /api/tracks/autoplay — наступні треки для автовідтворення (ТЗ 6.2)
export const listAutoplayTracks = asyncHandler(async (req, res) => {
  res.json(
    await fetchAutoplayTracks({ body: req.body || {}, currentUserId: req.user?.id || null }),
  );
});

// GET /api/tracks/:id
export const getTrack = asyncHandler(async (req, res) => {
  const track = await fetchTrackById({ trackId: req.params.id, currentUser: req.user });
  res.json({ track });
});

// PATCH /api/tracks/:id
export const patchTrack = asyncHandler(async (req, res) => {
  const track = await updateTrack(req.params.id, req.user, req.body);
  res.json({ track });
});

// POST /api/tracks/:id/plays — req.ip це IP клієнта (з урахуванням проксі Render, trust proxy)
export const addPlay = asyncHandler(async (req, res) => {
  res.json(await recordPlay(req.params.id, req.user, req.ip));
});

// DELETE /api/tracks/:id -> 204 No Content
export const removeTrack = asyncHandler(async (req, res) => {
  await deleteTrack(req.params.id, req.user);
  res.status(204).end();
});

// POST /api/tracks/upload-url — крок 2 з ТЗ 4.1: перевірка квоти і pre-signed URL
export const requestUploadUrl = asyncHandler(async (req, res) => {
  res.json(await createUploadTarget(req.user, req.body || {}));
});

// POST /api/tracks — крок 4: перевірка файлу в R2 і створення треку -> 201
export const publishTrack = asyncHandler(async (req, res) => {
  const track = await createTrack(req.user, req.body || {});
  res.status(201).json({ track });
});

// POST /api/tracks/:id/like -> { liked: true, like_count }
export const addLike = asyncHandler(async (req, res) => {
  res.json(await likeTrack(req.params.id, req.user));
});

// DELETE /api/tracks/:id/like -> { liked: false, like_count }
export const removeLike = asyncHandler(async (req, res) => {
  res.json(await unlikeTrack(req.params.id, req.user));
});
