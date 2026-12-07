import { asyncHandler } from '../../utils/httpError.js';
import { softDeleteAccount } from '../account/account.service.js';
import { QUOTA_BYTES } from '../tracks/media.rules.js';
import {
  findPublicUser,
  getUserTracks,
  getUserLikes,
  createAvatarUploadUrl,
  updateMe,
} from './users.service.js';

// GET /api/users/:username
export const getUser = asyncHandler(async (req, res) => {
  const user = await findPublicUser(req.params.username);
  res.json({ user });
});

// GET /api/users/:username/tracks
export const listUserTracks = asyncHandler(async (req, res) => {
  res.json(await getUserTracks(req.params.username, req.user, req.query));
});

// GET /api/users/:username/likes
export const listUserLikes = asyncHandler(async (req, res) => {
  res.json(await getUserLikes(req.params.username, req.user, req.query));
});

// POST /api/me/avatar/upload-url
export const avatarUploadUrl = asyncHandler(async (req, res) => {
  res.json(await createAvatarUploadUrl(req.user, req.body));
});

// PATCH /api/me
export const patchMe = asyncHandler(async (req, res) => {
  const user = await updateMe(req.user, req.body);
  res.json({ user });
});

// DELETE /api/me — м'яке видалення акаунта (ТЗ 2.3). Закриваємо й cookie поточної сесії.
// GET /api/me/quota — скільки місця під аудіо використано і скільки лишилося (ТЗ 4.1)
export const getMyQuota = asyncHandler(async (req, res) => {
  const used = Number(req.user.quota_used_bytes);
  res.json({
    quota_bytes: QUOTA_BYTES,
    used_bytes: used,
    free_bytes: Math.max(0, QUOTA_BYTES - used),
  });
});

export const deleteMe = asyncHandler(async (req, res) => {
  const result = await softDeleteAccount(req.user, req.body || {});
  res.clearCookie('refreshToken');
  res.json(result);
});
