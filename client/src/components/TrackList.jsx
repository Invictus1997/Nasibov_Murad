import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteTrack } from '../api/tracks.js';
import { useAuth } from '../auth/useAuth.js';
import { useRequireLogin } from '../hooks/useRequireLogin.js';
import { usePlayer } from '../player/PlayerContext.js';
import { copyLink } from '../utils/copyLink.js';
import { formatCount, formatDuration } from '../utils/format.js';
import { AddToPlaylistDialog } from './AddToPlaylistDialog.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { Cover } from './Cover.jsx';
import { LikeButton } from './LikeButton.jsx';
import { Menu } from './Menu.jsx';
import { useToast } from './toast/useToast.js';
import './TrackList.css';

const STATUS_LABEL = {
  deleted: 'Видалено автором',
  unavailable: 'Недоступно',
};

// Спільний список треків для головної, пошуку, профілю і плейлиста.
// onChange(id, changes) оновлює трек у списку сторінки (лайк),
// onDeleted(id) прибирає видалений трек, extraMenu(track) додає свої пункти меню.
// onMove(from, to) вмикає зміну порядку перетягуванням (картка 3.10, плейлист власника).
export function TrackList({ tracks, onChange, onDeleted, extraMenu, onMove }) {
  const player = usePlayer();
  const playable = tracks.filter((track) => isAvailable(track));
  const [drag, setDrag] = useState({ from: null, over: null });

  function dragProps(index) {
    if (!onMove) return {};
    return {
      draggable: true,
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(index));
        setDrag({ from: index, over: index });
      },
      onDragOver: (event) => {
        event.preventDefault();
        if (drag.over !== index) setDrag((prev) => ({ ...prev, over: index }));
      },
      onDrop: (event) => {
        event.preventDefault();
        if (drag.from !== null && drag.from !== index) onMove(drag.from, index);
        setDrag({ from: null, over: null });
      },
      onDragEnd: () => setDrag({ from: null, over: null }),
    };
  }

  // Для телефона і клавіатури (там перетягування незручне) — пункти меню «вгору/вниз»
  function moveMenu(index) {
    if (!onMove) return [];
    return [
      index > 0 && { label: 'Перемістити вгору', onClick: () => onMove(index, index - 1) },
      index < tracks.length - 1 && {
        label: 'Перемістити вниз',
        onClick: () => onMove(index, index + 1),
      },
    ];
  }

  return (
    <ol className={`track-list${onMove ? ' track-list--sortable' : ''}`}>
      {tracks.map((track, index) => (
        <TrackRow
          key={track.id}
          track={track}
          number={index + 1}
          rowProps={dragProps(index)}
          dragState={
            drag.from === index
              ? 'dragging'
              : drag.over === index && drag.from !== null
                ? 'over'
                : ''
          }
          sortable={Boolean(onMove)}
          isCurrent={player?.current?.id === track.id}
          isPlaying={player?.current?.id === track.id && player.isPlaying}
          onPlay={
            player && isAvailable(track)
              ? () =>
                  player.current?.id === track.id
                    ? player.togglePlay()
                    : player.playList(
                        playable,
                        playable.findIndex((t) => t.id === track.id),
                      )
              : null
          }
          onChange={(changes) => onChange?.(track.id, changes)}
          onDeleted={() => onDeleted?.(track.id)}
          extraMenu={[...moveMenu(index), ...(extraMenu?.(track) || [])]}
        />
      ))}
    </ol>
  );
}

function isAvailable(track) {
  return !track.status || track.status === 'available';
}

function TrackRow({
  track,
  number,
  isCurrent,
  isPlaying,
  onPlay,
  onChange,
  onDeleted,
  extraMenu,
  rowProps,
  dragState,
  sortable,
}) {
  const { user, updateUser } = useAuth();
  const player = usePlayer();
  const navigate = useNavigate();
  const toast = useToast();
  const requireLogin = useRequireLogin();
  const [dialog, setDialog] = useState(null);

  const available = isAvailable(track);
  const isOwn = user && track.author?.id === user.id;

  async function handleDelete() {
    try {
      await deleteTrack(track.id);
      const used = Number(user.quota_used_bytes);
      if (Number.isFinite(used)) {
        updateUser({ quota_used_bytes: Math.max(0, used - Number(track.size_bytes || 0)) });
      }
      toast.success('Трек видалено');
      setDialog(null);
      onDeleted();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const menu = available
    ? [
        player && { label: 'Відтворити далі', onClick: () => player.playNext(track) },
        player && { label: 'Додати в чергу', onClick: () => player.addToQueue(track) },
        {
          label: 'Додати в плейлист',
          onClick: () => requireLogin('Увійдіть, щоб додавати в плейлисти') && setDialog('add'),
        },
        { label: 'Копіювати посилання', onClick: () => copyLink(`/track/${track.id}`, toast) },
        isOwn && { label: 'Редагувати', onClick: () => navigate(`/track/${track.id}/edit`) },
        isOwn && { label: 'Видалити', danger: true, onClick: () => setDialog('delete') },
        ...extraMenu,
      ]
    : extraMenu;

  return (
    <li
      className={`track-row${available ? '' : ' track-row--off'}${isCurrent ? ' track-row--current' : ''}${dragState ? ` track-row--${dragState}` : ''}`}
      {...rowProps}
    >
      {sortable && (
        <span
          className="track-row__handle"
          title="Перетягніть, щоб змінити порядок"
          aria-hidden="true"
        >
          ⠿
        </span>
      )}
      <span className="track-row__lead">
        {onPlay ? (
          <button
            type="button"
            className="track-row__play"
            aria-label={isPlaying ? 'Пауза' : `Відтворити «${track.title}»`}
            onClick={onPlay}
          >
            {isPlaying ? '❚❚' : '▶'}
          </button>
        ) : (
          <span className="track-row__num">{number}</span>
        )}
      </span>

      <Cover src={available ? track.cover_url : null} size={44} />

      <span className="track-row__main">
        {available ? (
          <Link to={`/track/${track.id}`} className="track-row__title">
            {track.title}
          </Link>
        ) : (
          <span className="track-row__title">{track.title}</span>
        )}
        <span className="track-row__sub">
          {track.author && (
            <Link to={`/user/${track.author.username}`}>{track.author.display_name}</Link>
          )}
          {track.genre && <span className="track-row__genre">{track.genre.name}</span>}
          {track.is_hidden && <span className="badge badge--warn">Приховано модератором</span>}
          {!available && <span className="badge">{STATUS_LABEL[track.status]}</span>}
        </span>
      </span>

      {available && (
        <span className="track-row__plays" title="Прослуховування">
          ▷ {formatCount(track.play_count)}
        </span>
      )}
      {available && <LikeButton track={track} onChange={onChange} />}
      <span className="track-row__time">
        {available ? formatDuration(track.duration_seconds) : ''}
      </span>
      <Menu items={menu} label={`Дії з треком «${track.title}»`} />

      {dialog === 'add' && <AddToPlaylistDialog track={track} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <ConfirmDialog
          title="Видалити трек?"
          text={`«${track.title}» зникне з вашого профілю, пошуку і стрічок. Скасувати це не можна.`}
          onConfirm={handleDelete}
          onClose={() => setDialog(null)}
        />
      )}
    </li>
  );
}
