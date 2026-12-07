// Правила файлів за ТЗ п. 4.1–4.2. Ті самі ліміти перевіряє фронт (client/src/upload/files.js).
const MB = 1024 * 1024;

export const AUDIO_MAX_BYTES = 200 * MB;
export const COVER_MAX_BYTES = 5 * MB;
export const QUOTA_BYTES = 2048 * MB;
export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 1000;

const startsWith = (bytes, signature, offset = 0) =>
  bytes.length >= offset + signature.length &&
  signature.every((byte, i) => bytes[offset + i] === byte);

const ascii = (text) => [...text].map((ch) => ch.charCodeAt(0));

// ext -> дозволені MIME і перевірка сигнатури перших байтів файлу
export const AUDIO_FORMATS = {
  mp3: {
    mime: ['audio/mpeg', 'audio/mp3'],
    // ID3-тег або одразу MPEG frame sync (11 одиничних бітів)
    signature: (b) => startsWith(b, ascii('ID3')) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  },
  wav: {
    mime: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
    signature: (b) => startsWith(b, ascii('RIFF')) && startsWith(b, ascii('WAVE'), 8),
  },
  ogg: {
    mime: ['audio/ogg', 'application/ogg'],
    signature: (b) => startsWith(b, ascii('OggS')),
  },
  flac: {
    mime: ['audio/flac', 'audio/x-flac'],
    signature: (b) => startsWith(b, ascii('fLaC')),
  },
};

export const COVER_FORMATS = {
  jpg: { mime: ['image/jpeg'], signature: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: ['image/jpeg'], signature: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  png: {
    mime: ['image/png'],
    signature: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  webp: {
    mime: ['image/webp'],
    signature: (b) => startsWith(b, ascii('RIFF')) && startsWith(b, ascii('WEBP'), 8),
  },
};

export const UPLOAD_TYPES = {
  audio: { prefix: 'audio', formats: AUDIO_FORMATS, maxBytes: AUDIO_MAX_BYTES },
  cover: { prefix: 'covers', formats: COVER_FORMATS, maxBytes: COVER_MAX_BYTES },
};

export function extensionOf(name) {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

// Ключ має вигляд audio/<userId>/<uuid>.<ext>. Повертає ext, якщо ключ належить цьому користувачу.
export function parseOwnKey(key, type, userId) {
  if (typeof key !== 'string') return null;
  const { prefix, formats } = UPLOAD_TYPES[type];
  const match = key.match(new RegExp(`^${prefix}/${userId}/${UUID}\\.([a-z0-9]+)$`));
  return match && formats[match[1]] ? match[1] : null;
}
