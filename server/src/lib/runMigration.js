import { pool } from '../config/db.js';
import { up, down } from '../../migrations/1728320000000_initial-schema.js';

const action = process.argv[2] || 'up';

async function run() {
  // Міграція викликає pgm.sql(...) без await, тому запам'ятовуємо запит і чекаємо його нижче
  let pending = Promise.resolve();
  const pgm = {
    sql: (queryText) => (pending = pool.query(queryText)),
  };

  try {
    console.log(`Running migration: ${action}...`);
    if (action === 'down') {
      await down(pgm);
    } else {
      await up(pgm);
    }
    await pending;
    console.log(`Migration ${action} completed successfully.`);
  } catch (err) {
    console.error(`Migration error:`, err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

run();
