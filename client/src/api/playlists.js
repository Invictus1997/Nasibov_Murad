import { api } from './client.js';

export async function createPlaylist(fields) {
  const data = await api.post('/playlists', fields);
  return data.playlist;
}

export async function getPlaylist(id) {
  const data = await api.get(`/playlists/${id}`);
  return data.playlist;
}

export async function updatePlaylist(id, fields) {
  const data = await api.patch(`/playlists/${id}`, fields);
  return data.playlist;
}

export function deletePlaylist(id) {
  return api.delete(`/playlists/${id}`);
}

export function addTrackToPlaylist(playlistId, trackId) {
  return api.post(`/playlists/${playlistId}/tracks`, { track_id: trackId });
}

export function removeTrackFromPlaylist(playlistId, trackId) {
  return api.delete(`/playlists/${playlistId}/tracks/${trackId}`);
}

// Новий порядок усіх треків плейлиста (картка 3.10)
export function reorderPlaylist(playlistId, trackIds) {
  return api.put(`/playlists/${playlistId}/order`, { track_ids: trackIds });
}
