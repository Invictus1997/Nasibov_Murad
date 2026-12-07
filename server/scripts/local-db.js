// Локальна PostgreSQL без Docker і без інсталяції (пакет embedded-postgres).
// Запуск: npm run db:local  (вікно не закривати, поки працюєш з сервером)
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Дані бази лежать у домашній папці, поза репозиторієм
const dataDir = path.join(os.homedir(), '.soundclaude-pg');

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'app',
  password: 'app',
  port: 5432,
  persistent: true,
});

const firstRun = !fs.existsSync(dataDir);
if (firstRun) await pg.initialise();
await pg.start();
for (const name of ['app', 'app_test']) {
  // UTF8 потрібен для українського тексту (за замовчуванням Windows дає WIN1251)
  const client = pg.getPgClient();
  await client.connect();
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (exists.rowCount === 0) {
    await client.query(
      `CREATE DATABASE ${name} ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`,
    );
  }
  await client.end();
}
console.log('PostgreSQL працює: postgres://app:app@localhost:5432/app (Ctrl+C щоб зупинити)');

process.on('SIGINT', async () => {
  await pg.stop();
  process.exit(0);
});
