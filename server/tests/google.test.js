import { jest } from '@jest/globals';
import request from 'supertest';

// Вхід через Google у м'яко видалений акаунт (ТЗ 2.3). Перевірку токена Google підміняємо.
jest.unstable_mockModule('google-auth-library', () => ({
  OAuth2Client: class {
    async verifyIdToken() {
      return {
        getPayload: () => ({
          sub: 'google-123',
          email: 'author@test.local',
          email_verified: true,
          name: 'Author',
        }),
      };
    }
  },
}));
process.env.GOOGLE_CLIENT_ID = 'test-client';

const { app } = await import('../src/app.js');
const { resetDb, pool } = await import('./helpers.js');

let users;

beforeEach(async () => {
  ({ users } = await resetDb());
  await pool.query("UPDATE users SET deleted_at = NOW() - INTERVAL '3 days' WHERE id = $1", [
    users.author.id,
  ]);
});

afterAll(() => pool.end());

test('Google-вхід у видалений акаунт пропонує відновити замість реєстрації', async () => {
  const res = await request(app).post('/api/auth/google').send({ credential: 'x' });
  expect(res.status).toBe(403);
  expect(res.body.error.code).toBe('ACCOUNT_DELETED');
});

test('restore: true відновлює акаунт і входить', async () => {
  const res = await request(app).post('/api/auth/google').send({ credential: 'x', restore: true });
  expect(res.status).toBe(200);
  expect(res.body.user.username).toBe('author');
  const row = await pool.query('SELECT deleted_at, google_id FROM users WHERE id = $1', [
    users.author.id,
  ]);
  expect(row.rows[0]).toEqual({ deleted_at: null, google_id: 'google-123' });
});
