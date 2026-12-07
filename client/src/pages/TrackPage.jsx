import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getTrack } from '../api/tracks.js';
import { useAuth } from '../auth/useAuth.js';
import { AddToPlaylistDialog } from '../components/AddToPlaylistDialog.jsx';
import { Avatar, Cover } from '../components/Cover.jsx';
import { LikeButton } from '../components/LikeButton.jsx';
import { ReportDialog } from '../components/ReportDialog.jsx';
import { useToast } from '../components/toast/useToast.js';
import { useRequireLogin } from '../hooks/useRequireLogin.js';
import { usePlayer } from '../player/PlayerContext.js';
import { copyLink } from '../utils/copyLink.js';
import { formatCount, formatDate, formatDuration } from '../utils/format.js';
import NotFoundPage from './NotFoundPage.jsx';
import './TrackPage.css';

// Сторінка треку /track/:id (картка 1.12, ТЗ розділ 10)
export default function TrackPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const player = usePlayer();
  const toast = useToast();
  const requireLogin = useRequireLogin();
  const [state, setState] = useState({ id: null, track: null, error: null });
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getTrack(id)
      .then((track) => !cancelled && setState({ id, track, error: null }))
      .catch((error) => !cancelled && setState({ id, track: null, error }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state.id !== id) return <p className="page__hint">Завантаження…</p>;
  if (state.error?.status === 404) return <NotFoundPage />;
  if (state.error) return <p className="list-footer__error">{state.error.message}</p>;

  const track = state.track;
  const isOwn = user?.id === track.author.id;
  const isCurrent = player?.current?.id === track.id;
  const isPlaying = isCurrent && player.isPlaying;

  function patch(changes) {
    setState((prev) => ({ ...prev, track: { ...prev.track, ...changes } }));
  }

  function handlePlay() {
    if (isCurrent) player.togglePlay();
    else player.playList([track], 0);
  }

  return (
    <article className="track-page">
      <header className="track-head">
        <Cover src={track.cover_url} className="track-head__cover" />
        <div className="track-head__info">
          <span className="track-head__kind">
            Трек
            {track.genre && <span className="badge">{track.genre.name}</span>}
            {track.is_hidden && <span className="badge badge--warn">Приховано модератором</span>}
          </span>
          <h1>{track.title}</h1>
          <Link to={`/user/${track.author.username}`} className="track-head__author">
            <Avatar user={track.author} size={28} />
            {track.author.display_name}
          </Link>
          <p className="track-head__meta">
            {formatDuration(track.duration_seconds)} · ▷ {formatCount(track.play_count)}{' '}
            прослуховувань · {formatDate(track.created_at)}
          </p>

          <div className="actions">
            {player && (
              <button
                type="button"
                className="button track-head__play"
                aria-label={isPlaying ? 'Пауза' : 'Відтворити'}
                onClick={handlePlay}
              >
                {isPlaying ? '❚❚ Пауза' : '▶ Слухати'}
              </button>
            )}
            <LikeButton track={track} onChange={patch} />
            {player && !isCurrent && (
              <>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => player.playNext(track)}
                >
                  Відтворити далі
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => player.addToQueue(track)}
                >
                  Додати в чергу
                </button>
              </>
            )}
            <button
              type="button"
              className="button button--ghost"
              onClick={() =>
                requireLogin('Увійдіть, щоб додавати в плейлисти') && setIsAddOpen(true)
              }
            >
              Додати в плейлист
            </button>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => copyLink(`/track/${track.id}`, toast)}
            >
              Копіювати посилання
            </button>
            {isOwn ? (
              <Link to={`/track/${track.id}/edit`} className="button button--ghost">
                Редагувати
              </Link>
            ) : (
              <button
                type="button"
                className="button button--ghost"
                onClick={() =>
                  requireLogin('Увійдіть, щоб надіслати скаргу') && setIsReportOpen(true)
                }
              >
                Поскаржитися
              </button>
            )}
          </div>
        </div>
      </header>

      {track.description && <p className="track-page__description">{track.description}</p>}

      {isAddOpen && <AddToPlaylistDialog track={track} onClose={() => setIsAddOpen(false)} />}
      {isReportOpen && (
        <ReportDialog
          targetType="track"
          targetId={track.id}
          title={track.title}
          onClose={() => setIsReportOpen(false)}
        />
      )}
    </article>
  );
}
