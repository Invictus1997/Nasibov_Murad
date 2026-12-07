import { createContext, useContext } from 'react';

// Плеєр (картки 1.12 і 2.7). PlayerProvider кладе сюди стан і дії:
// { current, isPlaying, upcoming, volume, playList(tracks, index), togglePlay, next, prev,
//   seek, setVolume, playNext(track), addToQueue(track), removeUpcoming(index) }.
// Кнопка ▶ у списках треків з'являється, щойно провайдер є в дереві.
export const PlayerContext = createContext(null);

// Позиція відтворення окремо: вона змінюється кілька разів на секунду,
// і через неї не мають перемальовуватися всі списки треків.
export const PlayerTimeContext = createContext({ position: 0, duration: 0 });

export function usePlayer() {
  return useContext(PlayerContext);
}

export function usePlayerTime() {
  return useContext(PlayerTimeContext);
}
