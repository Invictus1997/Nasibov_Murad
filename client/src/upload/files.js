const MB = 1024 * 1024;

export const AUDIO_MAX_BYTES = 200 * MB;
export const COVER_MAX_BYTES = 5 * MB;
export const QUOTA_BYTES = 2048 * MB;
export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 1000;

const AUDIO_TYPES = {
  mp3: ['audio/mpeg', 'audio/mp3'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
  ogg: ['audio/ogg', 'application/ogg'],
  flac: ['audio/flac', 'audio/x-flac'],
};

const COVER_TYPES = {
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
};

export const AUDIO_ACCEPT = Object.keys(AUDIO_TYPES)
  .map((ext) => `.${ext}`)
  .join(',');
export const COVER_ACCEPT = Object.keys(COVER_TYPES)
  .map((ext) => `.${ext}`)
  .join(',');

function extensionOf(name) {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

// Деякі браузери не знають MIME для FLAC і дають порожній тип, тоді покладаємося на розширення.
function matchesType(file, allowed) {
  const types = allowed[extensionOf(file.name)];
  if (!types) return false;
  return !file.type || types.includes(file.type);
}

export function withMimeType(file, allowed = AUDIO_TYPES) {
  if (file.type) return file;
  const type = allowed[extensionOf(file.name)]?.[0];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

export function validateAudio(file, quotaUsedBytes = 0) {
  if (!matchesType(file, AUDIO_TYPES)) return 'Підтримуються лише MP3, WAV, OGG і FLAC';
  if (file.size === 0) return 'Файл порожній';
  if (file.size > AUDIO_MAX_BYTES) return 'Файл більший за 200 МБ';
  const free = QUOTA_BYTES - quotaUsedBytes;
  if (file.size > free) return `Недостатньо місця: вільно ${formatBytes(Math.max(0, free))}`;
  return null;
}

export function validateCover(file) {
  if (!matchesType(file, COVER_TYPES)) return 'Обкладинка має бути JPG, PNG або WebP';
  if (file.size > COVER_MAX_BYTES) return 'Обкладинка більша за 5 МБ';
  return null;
}

export function prepareCover(file) {
  return withMimeType(file, COVER_TYPES);
}

export function titleFromFileName(name) {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  return base.replace(/[_]+/g, ' ').trim().slice(0, TITLE_MAX);
}

// Спершу метадані через <audio>: це швидко й не тримає весь файл у пам'яті.
// Якщо браузер не віддав тривалість, декодуємо файл через Web Audio API.
export async function getAudioDuration(file) {
  const fromElement = await durationFromElement(file).catch(() => null);
  if (fromElement) return fromElement;
  return durationFromWebAudio(file);
}

function durationFromElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (value, error) => {
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      if (error) reject(error);
      else resolve(value);
    };
    audio.onloadedmetadata = () => {
      const d = audio.duration;
      done(Number.isFinite(d) && d > 0 ? Math.round(d) : null);
    };
    audio.onerror = () => done(null, new Error('metadata'));
    audio.src = url;
  });
}

async function durationFromWebAudio(file) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error('Браузер не підтримує Web Audio API');
  const ctx = new Ctx();
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    return Math.max(1, Math.round(buffer.duration));
  } finally {
    ctx.close();
  }
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(0)} КБ`;
  if (bytes < 1024 * MB) return `${(bytes / MB).toFixed(1)} МБ`;
  return `${(bytes / 1024 / MB).toFixed(2)} ГБ`;
}

export { formatDuration } from '../utils/format.js';
