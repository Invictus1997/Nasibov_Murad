import { api } from './client.js';

// Адмін-панель (картка 3.8). Усі запити лише для moderator і admin.

export function listReports(status, page = 1) {
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set('status', status);
  return api.get(`/admin/reports?${params}`);
}

export async function closeReport(id, status) {
  const data = await api.patch(`/admin/reports/${id}`, { status });
  return data.report;
}

export function listUsers(search, page = 1) {
  const params = new URLSearchParams({ search, page: String(page) });
  return api.get(`/admin/users?${params}`);
}

export function setUserBanned(id, banned) {
  return api.post(`/admin/users/${id}/${banned ? 'ban' : 'unban'}`);
}

export async function setUserRole(id, role) {
  const data = await api.patch(`/admin/users/${id}/role`, { role });
  return data.user;
}

// type: 'track' | 'playlist'
export function setHidden(type, id, hidden) {
  return api.post(`/admin/${type}s/${id}/${hidden ? 'hide' : 'unhide'}`);
}
