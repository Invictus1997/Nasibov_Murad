import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { createPlaylist } from '../api/playlists.js';
import { getUser, getUserLikes, getUserPlaylists, getUserTracks } from '../api/users.js';
import { useAuth } from '../auth/useAuth.js';
import { Avatar } from '../components/Cover.jsx';
import { ListFooter } from '../components/ListFooter.jsx';
import { Modal } from '../components/Modal.jsx';
import { PlaylistForm } from '../components/PlaylistForm.jsx';
import { PlaylistGrid } from '../components/PlaylistGrid.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { useToast } from '../components/toast/useToast.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { copyLink } from '../utils/copyLink.js';
import { formatDate } from '../utils/format.js';
import { updateById, withoutId } from '../utils/list.js';
import NotFoundPage from './NotFoundPage.jsx';
import './ProfilePage.css';

const TABS = [
  { id: 'tracks', label: 'Треки' },
  { id: 'playlists', label: 'Плейлисти' },
  { id: 'likes', label: 'Лайки' },
];

export default function ProfilePage() {
  const { username } = useParams();
  const [params, setParams] = useSearchParams();
  const { user: me } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState({ username: null, user: null, error: null });

  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'tracks';

  useEffect(() => {
    let cancelled = false;
    getUser(username)
      .then((user) => !cancelled && setProfile({ username, user, error: null }))
      .catch((error) => !cancelled && setProfile({ username, user: null, error }));
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (profile.username !== username) return <p className="page__hint">Завантаження…</p>;
  if (profile.error?.status === 404) return <NotFoundPage />;
  if (profile.error) return <p className="list-footer__error">{profile.error.message}</p>;

  const user = profile.user;
  const isMe = me?.id === user.id;

  return (
    <section>
      <header className="profile">
        <Avatar user={user} size={120} />
        <div className="profile__info">
          <h1>{user.display_name}</h1>
          <p className="profile__meta">
            @{user.username}
            {user.created_at && ` · на SoundClaude з ${formatDate(user.created_at)}`}
          </p>
          <div className="actions">
            <button
              type="button"
              className="button button--ghost"
              onClick={() => copyLink(`/user/${user.username}`, toast)}
            >
              Копіювати посилання
            </button>
            {isMe && (
              <Link to="/settings" className="button button--ghost">
                Редагувати профіль
              </Link>
            )}
          </div>
        </div>
      </header>

      <Tabs
        tabs={TABS}
        active={tab}
        onChange={(id) => setParams(id === 'tracks' ? {} : { tab: id }, { replace: true })}
      />

      {tab === 'tracks' && <TracksTab username={user.username} isMe={isMe} />}
      {tab === 'playlists' && <PlaylistsTab username={user.username} isMe={isMe} />}
      {tab === 'likes' && <LikesTab username={user.username} isMe={isMe} />}
    </section>
  );
}

function TracksTab({ username, isMe }) {
  const list = usePagedList((page) => getUserTracks(username, page), `tracks:${username}`);
  return (
    <>
      {isMe && (
        <div className="page-head">
          <span />
          <Link to="/upload" className="button">
            Завантажити трек
          </Link>
        </div>
      )}
      <TrackList
        tracks={list.items}
        onChange={(id, changes) => list.setItems(updateById(id, changes))}
        onDeleted={(id) => list.setItems(withoutId(id))}
      />
      <ListFooter
        list={list}
        empty={isMe ? 'Ви ще не завантажили жодного треку.' : 'Треків поки немає.'}
      />
    </>
  );
}

function PlaylistsTab({ username, isMe }) {
  const list = usePagedList((page) => getUserPlaylists(username, page), `playlists:${username}`);
  const [isCreating, setIsCreating] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  async function handleCreate(fields) {
    const playlist = await createPlaylist(fields);
    toast.success('Плейлист створено');
    navigate(`/playlist/${playlist.id}`);
  }

  return (
    <>
      {isMe && (
        <div className="page-head">
          <span />
          <button type="button" className="button" onClick={() => setIsCreating(true)}>
            + Новий плейлист
          </button>
        </div>
      )}
      <PlaylistGrid playlists={list.items} showOwner={false} />
      <ListFooter list={list} empty="Плейлистів поки немає." />
      {isCreating && (
        <Modal title="Новий плейлист" onClose={() => setIsCreating(false)}>
          <PlaylistForm
            submitLabel="Створити"
            onSubmit={handleCreate}
            onCancel={() => setIsCreating(false)}
          />
        </Modal>
      )}
    </>
  );
}

function LikesTab({ username, isMe }) {
  const list = usePagedList((page) => getUserLikes(username, page), `likes:${username}`);
  return (
    <>
      <TrackList
        tracks={list.items}
        onChange={(id, changes) => list.setItems(updateById(id, changes))}
        onDeleted={(id) => list.setItems(withoutId(id))}
      />
      <ListFooter list={list} empty={isMe ? 'Ви ще нічого не лайкнули.' : 'Лайків поки немає.'} />
    </>
  );
}
