import { api } from './client.js';

// Скарга на трек або плейлист (ТЗ п. 3.5, 7). target_type: 'track' | 'playlist'.
export async function createReport(fields) {
  const data = await api.post('/reports', fields);
  return data.report;
}
