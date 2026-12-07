import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middlewares/auth.middleware.js';
import {
  getUser,
  listUserTracks,
  listUserLikes,
  avatarUploadUrl,
  patchMe,
  deleteMe,
  getMyQuota,
} from './users.controller.js';
import { listUserPlaylists } from '../playlists/playlists.controller.js';

// Публічні профілі: /api/users/...
export const usersRouter = Router();
usersRouter.get('/:username', optionalAuth, getUser);
usersRouter.get('/:username/tracks', optionalAuth, listUserTracks);
usersRouter.get('/:username/likes', optionalAuth, listUserLikes);
usersRouter.get('/:username/playlists', optionalAuth, listUserPlaylists);

// Власний профіль: /api/me/... (лише для того, хто увійшов)
export const meRouter = Router();
meRouter.patch('/', requireAuth, patchMe);
meRouter.delete('/', requireAuth, deleteMe);
meRouter.get('/quota', requireAuth, getMyQuota);
meRouter.post('/avatar/upload-url', requireAuth, avatarUploadUrl);
