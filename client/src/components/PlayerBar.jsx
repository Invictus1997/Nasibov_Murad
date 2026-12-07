import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlayer, usePlayerTime } from '../player/PlayerContext.js';
import { formatDuration } from '../utils/format.js';
import { Cover } from './Cover.jsx';
import './PlayerBar.css';

const REPEAT_LABEL = {
  off: 'Повтор вимкнено',
  all: 'Повтор черги',
  one: 'Повтор треку',
};

// Глобальний плеєр (картка 1.12): живе в MainLayout, сам звук — у PlayerProvider.
export function PlayerBar() {
  const player = usePlayer();
  const [isQueueOpen, setIsQueueOpen] = useState(false);

  if (!player?.current) {
    return (
      <footer className="player-bar" aria-label="Плеєр">
        <span className="player-bar__empty">Оберіть трек, щоб почати слухати</span>
      </footer>
    );
  }

  const { current, isPlaying } = player;

  return (
    <footer className="player-bar player-bar--active" aria-label="Плеєр">
      <div className="player-bar__track">
        <Cover src={current.cover_url} size={48} />
        <span className="player-bar__info">
          <Link to={`/track/${current.id}`} className="player-bar__title">
            {current.title}
          </Link>
          <Link to={`/user/${current.author.username}`} className="player-bar__author">
            {current.author.display_name}
          </Link>
        </span>
      </div>

      <div className="player-bar__center">
        <div className="player-bar__controls">
          <button
            type="button"
            className={`player-btn${player.shuffle ? ' player-btn--on' : ''}`}
            aria-label="Перемішати"
            aria-pressed={player.shuffle}
            title={player.shuffle ? 'Перемішування увімкнено' : 'Перемішати'}
            onClick={() => player.setShuffle(!player.shuffle)}
          >
            🔀
          </button>
          <button
            type="button"
            className="player-btn"
            aria-label="Попередній"
            onClick={player.prev}
          >
            ⏮
          </button>
          <button
            type="button"
            className="player-btn player-btn--main"
            aria-label={isPlaying ? 'Пауза' : 'Відтворити'}
            onClick={player.togglePlay}
          >
            {isPlaying ? '❚❚' : '▶'}
          </button>
          <button type="button" className="player-btn" aria-label="Наступний" onClick={player.next}>
            ⏭
          </button>
          <button
            type="button"
            className={`player-btn${player.repeat !== 'off' ? ' player-btn--on' : ''}`}
            aria-label={REPEAT_LABEL[player.repeat]}
            title={REPEAT_LABEL[player.repeat]}
            onClick={player.cycleRepeat}
          >
            {player.repeat === 'one' ? '🔂' : '🔁'}
          </button>
        </div>
        <Progress fallbackDuration={current.duration_seconds} onSeek={player.seek} />
      </div>

      <div className="player-bar__side">
        <Volume value={player.volume} onChange={player.setVolume} />
        <button
          type="button"
          className={`player-btn player-btn--text${player.autoplay ? ' player-btn--on' : ''}`}
          aria-pressed={player.autoplay}
          title="Автовідтворення: коли черга закінчиться, грати схожі треки"
          onClick={() => player.setAutoplay(!player.autoplay)}
        >
          Авто
        </button>
        <button
          type="button"
          className={`player-btn${isQueueOpen ? ' player-btn--on' : ''}`}
          aria-label="Черга"
          aria-expanded={isQueueOpen}
          title="Черга"
          onClick={() => setIsQueueOpen((open) => !open)}
        >
          ☰
        </button>
      </div>

      {isQueueOpen && <QueuePanel onClose={() => setIsQueueOpen(false)} />}
    </footer>
  );
}

function Progress({ fallbackDuration, onSeek }) {
  const { position, duration } = usePlayerTime();
  // Поки користувач тягне повзунок, показуємо його значення, а перемотуємо лише при відпусканні
  const [dragValue, setDragValue] = useState(null);
  const total = duration || fallbackDuration || 0;
  const shown = dragValue ?? Math.min(position, total);

  function commit() {
    if (dragValue !== null) onSeek(dragValue);
    setDragValue(null);
  }

  return (
    <div className="player-progress">
      <span className="player-progress__time">{formatDuration(shown)}</span>
      <input
        type="range"
        className="player-range"
        min={0}
        max={total || 1}
        step={0.1}
        value={shown}
        aria-label="Позиція відтворення"
        style={{ '--fill': `${total ? (shown / total) * 100 : 0}%` }}
        onChange={(event) => setDragValue(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="player-progress__time">{formatDuration(total)}</span>
    </div>
  );
}

function Volume({ value, onChange }) {
  const lastRef = useRef(value || 0.8);
  const muted = value === 0;

  function toggleMute() {
    if (muted) onChange(lastRef.current || 0.8);
    else {
      lastRef.current = value;
      onChange(0);
    }
  }

  return (
    <div className="player-volume">
      <button
        type="button"
        className="player-btn"
        aria-label={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
        onClick={toggleMute}
      >
        {muted ? '🔇' : '🔊'}
      </button>
      <input
        type="range"
        className="player-range player-volume__range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        aria-label="Гучність"
        style={{ '--fill': `${value * 100}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

// Черга (ТЗ 6.1): поточний трек, ручна черга і решта контексту; будь-який можна прибрати
function QueuePanel({ onClose }) {
  const player = usePlayer();
  const ref = useRef(null);

  useEffect(() => {
    const close = (event) => {
      if (
        event.type === 'keydown'
          ? event.key === 'Escape'
          : !ref.current?.parentElement?.contains(event.target)
      )
        onClose();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [onClose]);

  return (
    <section className="queue-panel" ref={ref} aria-label="Черга відтворення">
      <h3 className="queue-panel__title">Зараз грає</h3>
      <ul className="queue-panel__list">
        <QueueItem track={player.current} />
      </ul>

      <h3 className="queue-panel__title">Далі</h3>
      {player.upcoming.length ? (
        <ol className="queue-panel__list">
          {player.upcoming.map((track, index) => (
            <QueueItem
              key={`${index}-${track.id}`}
              track={track}
              label={index < player.queueLength ? 'У черзі' : null}
              onRemove={() => player.removeUpcoming(index)}
            />
          ))}
        </ol>
      ) : (
        <p className="queue-panel__empty">
          {player.autoplay
            ? 'Черга порожня. Далі автовідтворення: схожі треки того ж жанру.'
            : 'Черга порожня'}
        </p>
      )}
    </section>
  );
}

function QueueItem({ track, label, onRemove }) {
  return (
    <li className="queue-item">
      <Cover src={track.cover_url} size={36} />
      <span className="queue-item__info">
        <span className="queue-item__title">{track.title}</span>
        <span className="queue-item__author">
          {track.author.display_name}
          {label && <span className="badge">{label}</span>}
        </span>
      </span>
      {onRemove && (
        <button
          type="button"
          className="player-btn queue-item__remove"
          aria-label={`Прибрати «${track.title}» з черги`}
          onClick={onRemove}
        >
          ✕
        </button>
      )}
    </li>
  );
}
