import { purgeDeletedAccounts } from '../modules/account/account.service.js';

// ТЗ 2.3: раз на добу остаточно видаляємо акаунти, видалені понад 30 днів тому
const RUN_EVERY_MS = 24 * 60 * 60 * 1000;

export function scheduleAccountPurge() {
  const run = () =>
    purgeDeletedAccounts()
      .then((count) => count && console.log(`[purge] Остаточно видалено акаунтів: ${count}`))
      .catch((err) => console.error('[purge] Помилка:', err.message));
  // Перший запуск — через хвилину після старту, щоб не гальмувати запуск сервера
  setTimeout(run, 60 * 1000);
  return setInterval(run, RUN_EVERY_MS);
}
