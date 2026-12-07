export const PLAYLIST_TITLE_MAX = 100;

export function validatePlaylist({ title }) {
  const value = title.trim();
  if (!value) return 'Введіть назву плейлиста';
  if (value.length > PLAYLIST_TITLE_MAX) return `Не більше ${PLAYLIST_TITLE_MAX} символів`;
  return null;
}
