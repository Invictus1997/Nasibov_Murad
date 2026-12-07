import { api } from './client.js';

const path = (username) => `/users/${encodeURIComponent(username)}`;

export async function getUser(username) {
  const data = await api.get(path(username));
  return data.user;
}

export function getUserTracks(username, page = 1) {
  return api.get(`${path(username)}/tracks?page=${page}`);
}

export function getUserPlaylists(username, page = 1, limit = 20) {
  return api.get(`${path(username)}/playlists?page=${page}&limit=${limit}`);
}

export function getUserLikes(username, page = 1) {
  return api.get(`${path(username)}/likes?page=${page}`);
}

// Зміна аватара, крок 1 (ТЗ 2.2): pre-signed URL для завантаження в сховище
export function requestAvatarUploadUrl(file) {
  return api.post('/me/avatar/upload-url', { content_type: file.type, size_bytes: file.size });
}

// PATCH /me: display_name і/або avatar_key (null — прибрати аватар)
export async function updateMe(fields) {
  const data = await api.patch('/me', fields);
  return data.user;
}
