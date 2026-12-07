import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  deletePlaylist,
  getPlaylist,
  removeTrackFromPlaylist,
  reorderPlaylist,
  updatePlaylist,
} from '../api/playlists.js';
import { useAuth } from '../auth/useAuth.js';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { Cover } from '../components/Cover.jsx';
import { Modal } from '../components/Modal.jsx';
import { PlaylistForm } from '../components/PlaylistForm.jsx';
import { ReportDialog } from '../components/ReportDialog.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { useToast } from '../components/toast/useToast.js';
import { useRequireLogin } from '../hooks/useRequireLogin.js';
import { usePlayer } from '../player/PlayerContext.js';
import { copyLink } from '../utils/copyLink.js';
import { pluralTracks } from '../utils/format.js';
import { moveItem, updateById, withoutId } from '../utils/list.js';
import NotFoundPage from './NotFoundPage.jsx';
import './PlaylistPage.css';

export default function PlaylistPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const player = usePlayer();
  const requireLogin = useRequireLogin();
  const [state, setState] = useState({ id: null, playlist: null, error: null });
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getPlaylist(id)
      .then((playlist) => !cancelled && setState({ id, playlist, error: null }))
      .catch((error) => !cancelled && setState({ id, playlist: null, error }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state.id !== id) return <p className="page__hint">Завантаження…</p>;
  if (state.error?.status === 404) return <NotFoundPage />;
  if (state.error) return <p className="list-footer__error">{state.error.message}</p>;

  const playlist = state.playlist;
  const isOwner = user?.id === playlist.owner.id;
  // «Відтворити» грає весь плейлист за порядком; недоступні треки плеєр відкидає сам
  const playable = playlist.tracks.filter((t) => !t.status || t.status === 'available');

  function playAll({ shuffle = false } = {}) {
    const start = shuffle ? Math.floor(Math.random() * playable.length) : 0;
    player.playList(playable, start, { shuffle });
  }

  function patch(changes) {
    setState((prev) => ({ ...prev, playlist: { ...prev.playlist, ...changes } }));
  }

  function setTracks(update) {
    setState((prev) => {
      const tracks = update(prev.playlist.tracks);
      return {
        ...prev,
        playlist: {
          ...prev.playlist,
          tracks,
          track_count: tracks.length,
          cover_url: tracks[0]?.cover_url ?? null,
        },
      };
    });
  }

  async function handleEdit(fields) {
    const updated = await updatePlaylist(playlist.id, fields);
    patch({ title: updated.title, is_private: updated.is_private });
    toast.success('Зміни збережено');
    setDialog(null);
  }

  async function handleDelete() {
    try {
      await deletePlaylist(playlist.id);
      toast.success('Плейлист видалено');
      navigate(`/user/${user.username}?tab=playlists`, { replace: true });
    } catch (err) {
      toast.error(err.message);
    }
  }

  // Перетягування (картка 3.10): порядок міняється одразу, при помилці повертається
  async function handleMove(from, to) {
    const before = playlist.tracks;
    const after = moveItem(before, from, to);
    setTracks(() => after);
    try {
      await reorderPlaylist(
        playlist.id,
        after.map((t) => t.id),
      );
    } catch (err) {
      setTracks(() => before);
      toast.error(err.message);
    }
  }

  async function handleRemove(track) {
    try {
      await removeTrackFromPlaylist(playlist.id, track.id);
      setTracks(withoutId(track.id));
      toast.success('Трек прибрано з плейлиста');
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <section>
      <header className="playlist-head">
        <Cover src={playlist.cover_url} className="playlist-head__cover" />
        <div className="playlist-head__info">
          <span className="playlist-head__kind">
            Плейлист {playlist.is_private && <span className="badge">Приватний</span>}
            {playlist.is_hidden && <span className="badge badge--warn">Приховано модератором</span>}
          </span>
          <h1>{playlist.title}</h1>
          <p className="playlist-head__meta">
            <Link to={`/user/${playlist.owner.username}`}>{playlist.owner.display_name}</Link>
            {' · '}
            {pluralTracks(playlist.track_count)}
          </p>
          <div className="actions">
            {player && playable.length > 0 && (
              <>
                <button type="button" className="button" onClick={() => playAll()}>
                  ▶ Відтворити
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => playAll({ shuffle: true })}
                >
                  🔀 Перемішати
                </button>
              </>
            )}
            {!playlist.is_private && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() => copyLink(`/playlist/${playlist.id}`, toast)}
              >
                Копіювати посилання
              </button>
            )}
            {!isOwner && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() =>
                  requireLogin('Увійдіть, щоб надіслати скаргу') && setDialog('report')
                }
              >
                Поскаржитися
              </button>
            )}
            {isOwner && (
              <>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setDialog('edit')}
                >
                  Редагувати
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setDialog('delete')}
                >
                  Видалити
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {isOwner && playlist.tracks.length > 1 && (
        <p className="field__hint playlist-hint">
          Порядок треків можна змінити перетягуванням або через меню «⋯».
        </p>
      )}
      {playlist.tracks.length ? (
        <TrackList
          tracks={playlist.tracks}
          onChange={(trackId, changes) => setTracks(updateById(trackId, changes))}
          onDeleted={(trackId) => setTracks(withoutId(trackId))}
          onMove={isOwner && playlist.tracks.length > 1 ? handleMove : undefined}
          extraMenu={(track) =>
            isOwner ? [{ label: 'Прибрати з плейлиста', onClick: () => handleRemove(track) }] : []
          }
        />
      ) : (
        <p className="list-footer">
          {isOwner
            ? 'Плейлист порожній. Додайте треки через меню «⋯» біля будь-якого треку.'
            : 'Плейлист порожній.'}
        </p>
      )}

      {dialog === 'edit' && (
        <Modal title="Редагувати плейлист" onClose={() => setDialog(null)}>
          <PlaylistForm
            initial={playlist}
            submitLabel="Зберегти"
            onSubmit={handleEdit}
            onCancel={() => setDialog(null)}
          />
        </Modal>
      )}
      {dialog === 'report' && (
        <ReportDialog
          targetType="playlist"
          targetId={playlist.id}
          title={playlist.title}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title="Видалити плейлист?"
          text={`Плейлист «${playlist.title}» буде видалено. Самі треки залишаться.`}
          onConfirm={handleDelete}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
