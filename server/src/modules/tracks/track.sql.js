// Спільні шматки SQL для треку: їх використовують треки, профіль, лайки і плейлисти,
// щоб трек скрізь мав однаковий формат (див. docs/api-sprint-2.md).

// Колонки для SELECT. Таблиці мають називатися t (tracks), u (users, автор), g (genres).
// userParam: номер параметра з id поточного користувача (для is_liked), або null для гостя.
export function trackColumns(userParam) {
  const isLiked = userParam
    ? `EXISTS(SELECT 1 FROM likes l WHERE l.track_id = t.id AND l.user_id = $${userParam})`
    : 'false';

  return `
    t.id, t.title, t.description, t.cover_url, t.audio_url, t.size_bytes,
    t.duration_seconds, t.play_count, t.like_count, t.is_hidden,
    t.created_at, t.updated_at,
    g.id AS genre_id, g.name AS genre_name,
    u.id AS author_id, u.username AS author_username,
    u.display_name AS author_display_name, u.avatar_url AS author_avatar_url,
    ${isLiked} AS is_liked,
    CASE
      WHEN t.deleted_at IS NOT NULL OR u.deleted_at IS NOT NULL THEN 'deleted'
      WHEN t.is_hidden OR u.is_banned THEN 'unavailable'
      ELSE 'available'
    END AS status`;
}

export const TRACK_JOINS = `
  JOIN users u ON u.id = t.author_id
  LEFT JOIN genres g ON g.id = t.genre_id`;

// Умова "трек можна показувати всім": не видалений, не прихований, автор активний.
export const TRACK_IS_PUBLIC = `
  t.deleted_at IS NULL AND t.is_hidden = false
  AND u.deleted_at IS NULL AND u.is_banned = false`;

// Рядок з БД -> JSON-об'єкт треку (як DTO-маппер у ASP.NET).
export function mapTrack(row) {
  const available = row.status === 'available';
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    cover_url: row.cover_url,
    audio_url: available ? row.audio_url : null,
    size_bytes: row.size_bytes,
    duration_seconds: row.duration_seconds,
    play_count: row.play_count,
    like_count: row.like_count,
    is_liked: row.is_liked,
    is_hidden: row.is_hidden,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    genre: row.genre_id ? { id: row.genre_id, name: row.genre_name } : null,
    author: {
      id: row.author_id,
      username: row.author_username,
      display_name: row.author_display_name,
      avatar_url: row.author_avatar_url,
    },
  };
}
