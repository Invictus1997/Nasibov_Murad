import { useEffect, useState } from 'react';
import { addTrackToPlaylist, createPlaylist } from '../api/playlists.js';
import { getUserPlaylists } from '../api/users.js';
import { useAuth } from '../auth/useAuth.js';
import { Cover } from './Cover.jsx';
import { Modal } from './Modal.jsx';
import { PlaylistForm } from './PlaylistForm.jsx';
import { useToast } from './toast/useToast.js';

export function AddToPlaylistDialog({ track, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const [playlists, setPlaylists] = useState(null);
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    getUserPlaylists(user.username, 1, 50)
      .then((data) => setPlaylists(data.items))
      .catch((err) => setError(err.message));
  }, [user.username]);

  async function add(playlist) {
    setBusyId(playlist.id);
    try {
      await addTrackToPlaylist(playlist.id, track.id);
      toast.success(`Додано в «${playlist.title}»`);
      onClose();
    } catch (err) {
      toast.error(err.message);
      setBusyId(null);
    }
  }

  async function createAndAdd(fields) {
    const playlist = await createPlaylist(fields);
    await add(playlist);
  }

  return (
    <Modal title="Додати в плейлист" onClose={onClose}>
      {isCreating ? (
        <PlaylistForm
          submitLabel="Створити і додати"
          onSubmit={createAndAdd}
          onCancel={() => setIsCreating(false)}
        />
      ) : (
        <>
          {error && <p className="field__error">{error}</p>}
          {!playlists && !error && <p className="modal__text">Завантаження…</p>}
          {playlists && !playlists.length && (
            <p className="modal__text">У вас ще немає плейлистів.</p>
          )}
          {playlists?.length > 0 && (
            <ul className="pick-list">
              {playlists.map((playlist) => (
                <li key={playlist.id}>
                  <button
                    type="button"
                    className="pick-list__item"
                    disabled={busyId !== null}
                    onClick={() => add(playlist)}
                  >
                    <Cover src={playlist.cover_url} size={40} />
                    <span className="pick-list__title">{playlist.title}</span>
                    {playlist.is_private && <span className="badge">Приватний</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="button" onClick={() => setIsCreating(true)}>
            + Новий плейлист
          </button>
        </>
      )}
    </Modal>
  );
}
