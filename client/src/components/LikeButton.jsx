import { useState } from 'react';
import { likeTrack, unlikeTrack } from '../api/tracks.js';
import { useRequireLogin } from '../hooks/useRequireLogin.js';
import { formatCount } from '../utils/format.js';
import { useToast } from './toast/useToast.js';

// Лайк = збереження (п. 7 ТЗ). Стан міняється одразу, а якщо сервер відмовив, повертається назад.
export function LikeButton({ track, onChange }) {
  const [isBusy, setIsBusy] = useState(false);
  const requireLogin = useRequireLogin();
  const toast = useToast();

  async function toggle() {
    if (isBusy || !requireLogin('Увійдіть, щоб ставити лайки')) return;
    const before = { is_liked: track.is_liked, like_count: track.like_count };
    const liked = !track.is_liked;
    onChange({ is_liked: liked, like_count: Math.max(0, track.like_count + (liked ? 1 : -1)) });
    setIsBusy(true);
    try {
      const data = liked ? await likeTrack(track.id) : await unlikeTrack(track.id);
      if (data) onChange({ is_liked: data.liked, like_count: data.like_count });
    } catch (err) {
      onChange(before);
      toast.error(err.message);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`like${track.is_liked ? ' like--on' : ''}`}
      aria-pressed={Boolean(track.is_liked)}
      aria-label={track.is_liked ? 'Прибрати лайк' : 'Лайкнути'}
      onClick={toggle}
    >
      <span aria-hidden="true">{track.is_liked ? '♥' : '♡'}</span>
      {formatCount(track.like_count)}
    </button>
  );
}
