import { asyncHandler } from '../../utils/httpError.js';
import * as service from './playlists.service.js';

// POST /api/playlists -> 201
export const create = asyncHandler(async (req, res) => {
  const playlist = await service.createPlaylist(req.user, req.body);
  res.status(201).json({ playlist });
});

// GET /api/playlists/:id
export const getOne = asyncHandler(async (req, res) => {
  const playlist = await service.getPlaylist(req.params.id, req.user);
  res.json({ playlist });
});

// PATCH /api/playlists/:id
export const update = asyncHandler(async (req, res) => {
  const playlist = await service.updatePlaylist(req.params.id, req.user, req.body);
  res.json({ playlist });
});

// DELETE /api/playlists/:id -> 204
export const remove = asyncHandler(async (req, res) => {
  await service.deletePlaylist(req.params.id, req.user);
  res.status(204).end();
});

// POST /api/playlists/:id/tracks -> 201
export const addTrack = asyncHandler(async (req, res) => {
  const result = await service.addTrack(req.params.id, req.user, req.body.track_id);
  res.status(201).json(result);
});

// DELETE /api/playlists/:id/tracks/:trackId -> 204
export const removeTrack = asyncHandler(async (req, res) => {
  await service.removeTrack(req.params.id, req.user, req.params.trackId);
  res.status(204).end();
});

// PUT /api/playlists/:id/order -> 204
export const reorder = asyncHandler(async (req, res) => {
  await service.reorderTracks(req.params.id, req.user, req.body.track_ids);
  res.status(204).end();
});

// GET /api/users/:username/playlists
export const listUserPlaylists = asyncHandler(async (req, res) => {
  res.json(await service.getUserPlaylists(req.params.username, req.user, req.query));
});
