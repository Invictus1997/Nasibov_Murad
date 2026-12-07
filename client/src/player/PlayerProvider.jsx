import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getAutoplayTracks, getTrack, recordPlay } from '../api/tracks.js';
import { useToast } from '../components/toast/useToast.js';
import { PlayerContext, PlayerTimeContext } from './PlayerContext.js';

// ТЗ 6.3: прослуховування зараховується після 10 секунд безперервного відтворення
const COUNT_AFTER_SECONDS = 10;
// «Назад» у перші секунди треку переходить на попередній, пізніше — перемотує на початок
const RESTART_THRESHOLD_SECONDS = 3;
const VOLUME_KEY = 'player.volume';
const AUTOPLAY_KEY = 'player.autoplay';

function readAutoplay() {
  try {
    return localStorage.getItem(AUTOPLAY_KEY) !== 'false';
  } catch {
    return true;
  }
}

function readVolume() {
  try {
    const saved = Number(localStorage.getItem(VOLUME_KEY));
    return saved >= 0 && saved <= 1 && localStorage.getItem(VOLUME_KEY) !== null ? saved : 0.8;
  } catch {
    return 0.8;
  }
}

const STATE_KEY = 'player.state';
const POSITION_KEY = 'player.position';
const REPEAT_MODES = ['off', 'all', 'one'];

// ТЗ 6.1: черга, поточний трек і позиція зберігаються в localStorage
// і відновлюються після перезавантаження сторінки без автоматичного запуску
function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY));
    if (saved?.current?.id && saved.current.audio_url) return saved;
  } catch {
    // пошкоджені дані — починаємо з чистого плеєра
  }
  return null;
}

function readPosition() {
  try {
    return Math.max(0, Number(localStorage.getItem(POSITION_KEY)) || 0);
  } catch {
    return 0;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // приватний режим або переповнене сховище — просто не зберігаємо
  }
}

function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const EMPTY = {
  current: null,
  // Контекст відтворення (ТЗ 6.1): список, з якого запустили трек, і позиція в ньому
  context: [],
  contextIndex: -1,
  // Ручна черга («Відтворити далі», «Додати в чергу») грає раніше за решту контексту
  queue: [],
  // Порядок контексту до перемішування, щоб повернути його, коли shuffle вимкнуть
  original: null,
};

export function PlayerProvider({ children }) {
  const toast = useToast();
  // Один <audio> на весь застосунок. Створюється в ефекті нижче, читається лише в обробниках.
  const audioRef = useRef(null);

  const [saved] = useState(readSaved);
  const [state, setState] = useState(() =>
    saved
      ? {
          current: saved.current,
          context: saved.context || [],
          contextIndex: saved.contextIndex ?? -1,
          queue: saved.queue || [],
          original: saved.original || null,
        }
      : EMPTY,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(readVolume);
  const [time, setTime] = useState(() => ({
    position: saved ? readPosition() : 0,
    duration: saved?.current.duration_seconds || 0,
  }));
  // Shuffle і repeat (картка 3.7, ТЗ 6.1): repeat — 'off' | 'all' (черга) | 'one' (трек)
  const [shuffle, setShuffleState] = useState(Boolean(saved?.shuffle));
  const [repeat, setRepeatState] = useState(
    REPEAT_MODES.includes(saved?.repeat) ? saved.repeat : 'off',
  );
  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  useLayoutEffect(() => {
    repeatRef.current = repeat;
    shuffleRef.current = shuffle;
  }, [repeat, shuffle]);
  // Автовідтворення (ТЗ 6.2), користувач може вимкнути в плеєрі
  const [autoplay, setAutoplayState] = useState(readAutoplay);
  const autoplayRef = useRef(autoplay);
  useLayoutEffect(() => {
    autoplayRef.current = autoplay;
  }, [autoplay]);
  // Треки, які вже грали в цій сесії: автовідтворення їх не повторює
  const playedRef = useRef(new Set());

  // Обробники подій <audio> підписуються один раз, тому читають актуальний стан через ref
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);
  const requestRef = useRef(0);
  const listenRef = useRef({ trackId: null, seconds: 0, lastTime: 0, counted: false });
  const needsReloadRef = useRef(false);
  const nextRef = useRef(() => {});

  const play = useCallback(async () => {
    const audio = audioRef.current;
    try {
      await audio.play();
    } catch (err) {
      // AbortError — нормально, якщо трек змінили до старту; NotAllowedError — браузер заблокував
      if (err.name !== 'AbortError') setIsPlaying(false);
    }
  }, []);

  // Запуск треку. Спершу перевіряємо, що трек досі доступний (ТЗ 6.4: видалений або
  // прихований трек у черзі пропускається) і беремо свіжий audio_url.
  const startTrack = useCallback(
    async (track) => {
      const audio = audioRef.current;
      const requestId = ++requestRef.current;

      let fresh = track;
      try {
        fresh = await getTrack(track.id);
      } catch (err) {
        if (requestId !== requestRef.current) return;
        if (err.status === 404) {
          nextRef.current();
          return;
        }
        // Мережа чи сервер недоступні — пробуємо грати з тим, що маємо
      }
      if (requestId !== requestRef.current) return;
      if (fresh.status && fresh.status !== 'available') {
        nextRef.current();
        return;
      }

      setState((prev) => ({ ...prev, current: fresh }));
      playedRef.current.add(fresh.id);
      listenRef.current = { trackId: fresh.id, seconds: 0, lastTime: 0, counted: false };
      needsReloadRef.current = false;
      setTime({ position: 0, duration: fresh.duration_seconds || 0 });
      writeStorage(POSITION_KEY, '0');
      audio.src = fresh.audio_url;
      audio.currentTime = 0;
      play();
    },
    [play],
  );

  const stopAtEnd = useCallback(() => {
    const audio = audioRef.current;
    audio.pause();
    audio.currentTime = 0;
    setIsPlaying(false);
  }, []);

  // Кінець контексту (ТЗ 6.2): треки того ж жанру, що й останній, за популярністю,
  // без уже зіграних у сесії. Знайдені треки стають новим контекстом.
  const continueWithAutoplay = useCallback(async () => {
    const requestId = ++requestRef.current;
    const last = stateRef.current.current;
    try {
      const { items } = await getAutoplayTracks({
        genreId: last?.genre?.id,
        excludeIds: [...playedRef.current],
      });
      if (requestId !== requestRef.current) return;
      if (items.length) {
        setState((prev) => ({ ...prev, context: items, contextIndex: 0, original: null }));
        startTrack(items[0]);
        return;
      }
    } catch {
      // немає мережі чи сервер недоступний — просто зупиняємось
    }
    if (requestId === requestRef.current) stopAtEnd();
  }, [startTrack, stopAtEnd]);

  const next = useCallback(() => {
    const { queue, context, contextIndex } = stateRef.current;
    if (queue.length) {
      setState((prev) => ({ ...prev, queue: prev.queue.slice(1) }));
      startTrack(queue[0]);
    } else if (contextIndex + 1 < context.length) {
      setState((prev) => ({ ...prev, contextIndex: contextIndex + 1 }));
      startTrack(context[contextIndex + 1]);
    } else if (repeatRef.current === 'all' && context.length) {
      setState((prev) => ({ ...prev, contextIndex: 0 }));
      startTrack(context[0]);
    } else if (autoplayRef.current) {
      continueWithAutoplay();
    } else {
      requestRef.current += 1;
      stopAtEnd();
    }
  }, [startTrack, stopAtEnd, continueWithAutoplay]);
  useLayoutEffect(() => {
    nextRef.current = next;
  }, [next]);

  const prev = useCallback(() => {
    const audio = audioRef.current;
    const { current, context, contextIndex } = stateRef.current;
    const inContext = current && context[contextIndex]?.id === current.id;
    if (audio.currentTime > RESTART_THRESHOLD_SECONDS || !inContext || contextIndex === 0) {
      audio.currentTime = 0;
      return;
    }
    setState((prevState) => ({ ...prevState, contextIndex: contextIndex - 1 }));
    startTrack(context[contextIndex - 1]);
  }, [startTrack]);

  const playList = useCallback(
    // options.shuffle — примусово ввімкнути/вимкнути перемішування для цього запуску
    (tracks, index = 0, options = {}) => {
      const list = tracks.filter((t) => !t.status || t.status === 'available');
      const start = Math.max(
        0,
        list.findIndex((t) => t.id === tracks[index]?.id),
      );
      if (!list.length) return;
      const useShuffle = options.shuffle ?? shuffleRef.current;
      if (options.shuffle !== undefined) setShuffleState(options.shuffle);
      if (useShuffle) {
        // Обраний трек першим, решта списку — у випадковому порядку
        const rest = shuffled(list.filter((_, i) => i !== start));
        setState((prevState) => ({
          ...prevState,
          context: [list[start], ...rest],
          contextIndex: 0,
          original: list,
        }));
      } else {
        setState((prevState) => ({
          ...prevState,
          context: list,
          contextIndex: start,
          original: null,
        }));
      }
      startTrack(list[start]);
    },
    [startTrack],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    const { current } = stateRef.current;
    if (!current) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    // Після помилки мережі джерело треба завантажити заново і продовжити з тієї ж позиції
    if (needsReloadRef.current) {
      const resumeAt = audio.currentTime;
      needsReloadRef.current = false;
      audio.src = current.audio_url;
      audio.addEventListener(
        'loadedmetadata',
        () => {
          audio.currentTime = resumeAt;
        },
        { once: true },
      );
    }
    play();
  }, [play]);

  const seek = useCallback((seconds) => {
    const audio = audioRef.current;
    audio.currentTime = seconds;
    setTime((prevTime) => ({ ...prevTime, position: seconds }));
  }, []);

  const setVolume = useCallback((value) => {
    const audio = audioRef.current;
    audio.volume = value;
    setVolumeState(value);
    try {
      localStorage.setItem(VOLUME_KEY, String(value));
    } catch {
      // приватний режим браузера — гучність просто не запам'ятається
    }
  }, []);

  // Shuffle перемішує те, що ще не грало; при вимкненні повертаємо початковий порядок
  const setShuffle = useCallback((on) => {
    setShuffleState(on);
    setState((prev) => {
      if (on) {
        const played = prev.context.slice(0, prev.contextIndex + 1);
        const rest = shuffled(prev.context.slice(prev.contextIndex + 1));
        return { ...prev, context: [...played, ...rest], original: prev.context };
      }
      if (!prev.original) return prev;
      const index = prev.original.findIndex((t) => t.id === prev.current?.id);
      return {
        ...prev,
        context: prev.original,
        contextIndex: index >= 0 ? index : prev.contextIndex,
        original: null,
      };
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatState((mode) => REPEAT_MODES[(REPEAT_MODES.indexOf(mode) + 1) % REPEAT_MODES.length]);
  }, []);

  const setAutoplay = useCallback((value) => {
    setAutoplayState(value);
    try {
      localStorage.setItem(AUTOPLAY_KEY, String(value));
    } catch {
      // приватний режим браузера — налаштування не запам'ятається
    }
  }, []);

  const playNext = useCallback(
    (track) => {
      if (!stateRef.current.current) {
        playList([track], 0);
        return;
      }
      setState((prevState) => ({ ...prevState, queue: [track, ...prevState.queue] }));
      toast.info('Трек зіграє наступним');
    },
    [playList, toast],
  );

  const addToQueue = useCallback(
    (track) => {
      if (!stateRef.current.current) {
        playList([track], 0);
        return;
      }
      setState((prevState) => ({ ...prevState, queue: [...prevState.queue, track] }));
      toast.info('Додано в чергу');
    },
    [playList, toast],
  );

  // index — позиція в upcoming: спершу ручна черга, далі решта контексту
  const removeUpcoming = useCallback((index) => {
    setState((prevState) => {
      if (index < prevState.queue.length) {
        return { ...prevState, queue: prevState.queue.filter((_, i) => i !== index) };
      }
      const at = prevState.contextIndex + 1 + (index - prevState.queue.length);
      const removedId = prevState.context[at]?.id;
      return {
        ...prevState,
        context: prevState.context.filter((_, i) => i !== at),
        original: prevState.original?.filter((t) => t.id !== removedId) || null,
      };
    });
  }, []);

  // Події <audio>: стан відтворення, прогрес, зарахування прослуховування, помилки
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;
    audio.volume = volume;

    // Відновлення після перезавантаження: трек і позиція на місці, але без запуску
    const restored = stateRef.current.current;
    if (restored) {
      const position = readPosition();
      listenRef.current = { trackId: restored.id, seconds: 0, lastTime: position, counted: false };
      audio.src = restored.audio_url;
      audio.addEventListener(
        'loadedmetadata',
        () => {
          audio.currentTime = Math.min(position, audio.duration || position);
        },
        { once: true },
      );
    }
    let lastSavedAt = 0;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      setIsPlaying(false);
      writeStorage(POSITION_KEY, String(audio.currentTime));
      // «Безперервне» відтворення: після паузи 10 секунд рахуються заново
      listenRef.current.seconds = 0;
    };
    const onTime = () => {
      const position = audio.currentTime;
      setTime({ position, duration: Number.isFinite(audio.duration) ? audio.duration : 0 });
      // Позицію пишемо не частіше ніж раз на 3 секунди
      if (Math.abs(position - lastSavedAt) >= 3) {
        lastSavedAt = position;
        writeStorage(POSITION_KEY, String(position));
      }

      const listen = listenRef.current;
      const delta = position - listen.lastTime;
      listen.lastTime = position;
      // Перемотування (стрибок) не рахується як прослуховування
      if (delta > 0 && delta < 1.5 && !audio.paused) listen.seconds += delta;
      if (!listen.counted && listen.seconds >= COUNT_AFTER_SECONDS) {
        listen.counted = true;
        recordPlay(listen.trackId).catch(() => {});
      }
    };
    const onSeeking = () => {
      listenRef.current.seconds = 0;
      listenRef.current.lastTime = audio.currentTime;
    };
    const onEnded = () => {
      // Повтор треку: починаємо спочатку, і це нове прослуховування
      if (repeatRef.current === 'one') {
        listenRef.current = { ...listenRef.current, seconds: 0, lastTime: 0, counted: false };
        audio.currentTime = 0;
        audio.play().catch(() => setIsPlaying(false));
        return;
      }
      nextRef.current();
    };
    const onError = () => {
      if (!audio.src || !stateRef.current.current) return;
      const code = audio.error?.code;
      if (!navigator.onLine || code === MediaError.MEDIA_ERR_NETWORK) {
        needsReloadRef.current = true;
        setIsPlaying(false);
        toast.error('Немає підключення до мережі');
        return;
      }
      // Пошкоджений файл (ТЗ 6.4): повідомляємо і переходимо до наступного треку
      toast.error('Не вдалося відтворити трек');
      nextRef.current();
    };
    const onOffline = () => {
      if (audio.paused) return;
      audio.pause();
      needsReloadRef.current = true;
      toast.error('Немає підключення до мережі');
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('seeking', onSeeking);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    window.addEventListener('offline', onOffline);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('seeking', onSeeking);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      window.removeEventListener('offline', onOffline);
      audio.pause();
      audio.removeAttribute('src');
      audioRef.current = null;
    };
    // volume застосовується через setVolume; тут лише початкове значення
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  // Зберігаємо чергу й налаштування при кожній зміні (позиція — окремо, в onTime)
  useEffect(() => {
    if (!state.current) {
      writeStorage(STATE_KEY, '');
      return;
    }
    writeStorage(
      STATE_KEY,
      JSON.stringify({
        current: state.current,
        context: state.context,
        contextIndex: state.contextIndex,
        queue: state.queue,
        original: state.original,
        shuffle,
        repeat,
      }),
    );
  }, [state, shuffle, repeat]);

  const upcoming = useMemo(
    () => [...state.queue, ...state.context.slice(state.contextIndex + 1)],
    [state.queue, state.context, state.contextIndex],
  );

  const { current, queue } = state;
  const value = useMemo(
    () => ({
      current,
      isPlaying,
      upcoming,
      queueLength: queue.length,
      volume,
      autoplay,
      setAutoplay,
      shuffle,
      setShuffle,
      repeat,
      cycleRepeat,
      playList,
      togglePlay,
      next,
      prev,
      seek,
      setVolume,
      playNext,
      addToQueue,
      removeUpcoming,
    }),
    [
      current,
      queue.length,
      isPlaying,
      upcoming,
      volume,
      autoplay,
      setAutoplay,
      shuffle,
      setShuffle,
      repeat,
      cycleRepeat,
      playList,
      togglePlay,
      next,
      prev,
      seek,
      setVolume,
      playNext,
      addToQueue,
      removeUpcoming,
    ],
  );

  return (
    <PlayerContext.Provider value={value}>
      <PlayerTimeContext.Provider value={time}>{children}</PlayerTimeContext.Provider>
    </PlayerContext.Provider>
  );
}
