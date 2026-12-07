import { Link } from 'react-router-dom';
import { pluralTracks } from '../utils/format.js';
import { Cover } from './Cover.jsx';

export function PlaylistGrid({ playlists, showOwner = true }) {
  return (
    <ul className="card-grid">
      {playlists.map((playlist) => (
        <li key={playlist.id}>
          <Link to={`/playlist/${playlist.id}`} className="card">
            <Cover src={playlist.cover_url} className="card__cover" />
            <span className="card__title">{playlist.title}</span>
            <span className="card__sub">
              {showOwner && playlist.owner ? `${playlist.owner.display_name} · ` : ''}
              {pluralTracks(playlist.track_count ?? 0)}
              {playlist.is_private && ' · приватний'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
