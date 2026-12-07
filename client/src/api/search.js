import { api } from './client.js';

export function search(q, type, page = 1) {
  const params = new URLSearchParams({ q, type, page: String(page) });
  return api.get(`/search?${params}`);
}
