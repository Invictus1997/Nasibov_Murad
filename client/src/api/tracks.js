import { ApiError, api } from './client.js';

export async function getGenres() {
  const data = await api.get('/genres', { auth: false });
  return data.genres;
}

// Крок 2 з п. 4.1 ТЗ: бекенд перевіряє квоту і видає pre-signed URL для R2.
export function requestUploadUrl({ type, file }) {
  return api.post('/tracks/upload-url', {
    type,
    filename: file.name,
    content_type: file.type,
    size_bytes: file.size,
  });
}

// Файл іде напряму в R2, тому без Authorization. XHR, бо fetch не віддає прогрес відправки.
export function uploadToStorage(url, file, { onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new ApiError(xhr.status, 'STORAGE_UPLOAD_FAILED', 'Не вдалося завантажити файл'));
    };
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'Немає підключення до мережі'));
    xhr.onabort = () => reject(new ApiError(0, 'ABORTED', 'Завантаження скасовано'));

    if (signal) {
      if (signal.aborted) return xhr.abort();
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(file);
  });
}

// Крок 4: бекенд перевіряє файл у R2 і створює запис треку.
export async function createTrack(fields) {
  const data = await api.post('/tracks', fields);
  return data.track;
}

export async function getTrack(id) {
  const data = await api.get(`/tracks/${id}`);
  return data.track;
}

export async function updateTrack(id, fields) {
  const data = await api.patch(`/tracks/${id}`, fields);
  return data.track;
}

export function deleteTrack(id) {
  return api.delete(`/tracks/${id}`);
}

export function getNewTracks(page = 1) {
  return api.get(`/tracks?sort=newest&page=${page}`);
}

export function getPopularTracks(page = 1) {
  return api.get(`/tracks/popular?page=${page}`);
}

// ТЗ 8.2. source: 'personal' — рекомендації за жанрами, 'popular' — холодний старт
export function getRecommendedTracks(page = 1) {
  return api.get(`/tracks/recommended?page=${page}`);
}

// ТЗ 6.2: що грати, коли контекст закінчився
export function getAutoplayTracks({ genreId, excludeIds }) {
  return api.post('/tracks/autoplay', { genre_id: genreId ?? null, exclude_ids: excludeIds });
}

// ТЗ 6.3: плеєр викликає після 10 секунд відтворення; ліміт 1 раз на 30 хв рахує сервер
export function recordPlay(id) {
  return api.post(`/tracks/${id}/plays`);
}

export function likeTrack(id) {
  return api.post(`/tracks/${id}/like`);
}

export function unlikeTrack(id) {
  return api.delete(`/tracks/${id}/like`);
}
