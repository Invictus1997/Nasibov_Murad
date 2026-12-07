import { pool } from '../src/config/db.js';
import bcrypt from 'bcrypt';

// Фіксований список жанрів з ТЗ 4.4
const GENRES = [
  'Pop',
  'Rock',
  'Hip-Hop',
  'Electronic',
  'Jazz',
  'Classical',
  'Metal',
  'Folk',
  'R&B',
  'Ambient',
  'Інше',
];

// Тестові акаунти з паролем Password1 і демо-треки без файлів — лише для розробки.
// На продакшні вони дали б будь-кому адмінський доступ.
const WITH_TEST_DATA = process.env.NODE_ENV !== 'production';

async function seed() {
  const client = await pool.connect();
  try {
    console.log('--- Starting Database Seed ---');
    await client.query('BEGIN');

    // 1. Seed Genres
    console.log('Seeding genres...');
    for (const genre of GENRES) {
      await client.query(
        `INSERT INTO genres (name)
         VALUES ($1)
         ON CONFLICT (name) DO NOTHING`,
        [genre],
      );
    }

    // Жанри не з ТЗ (раніше тут був Indie) прибираємо, якщо ними ще не позначено жодного треку
    await client.query(
      `DELETE FROM genres g
       WHERE NOT (g.name = ANY($1::text[]))
         AND NOT EXISTS (SELECT 1 FROM tracks t WHERE t.genre_id = g.id)`,
      [GENRES],
    );

    if (!WITH_TEST_DATA) {
      await client.query('COMMIT');
      console.log('--- Production: seeded genres only ---');
      return;
    }

    // 2. Seed Test Users
    console.log('Seeding initial test users...');
    const defaultPasswordHash = await bcrypt.hash('Password1', 10);

    const testUsers = [
      {
        email: 'admin@test.local',
        username: 'admin',
        display_name: 'Administrator',
        role: 'admin',
        email_verified: true,
      },
      {
        email: 'moderator@test.local',
        username: 'moderator',
        display_name: 'Lead Moderator',
        role: 'moderator',
        email_verified: true,
      },
      {
        email: 'user@test.local',
        username: 'testuser',
        display_name: 'Test Artist',
        role: 'user',
        email_verified: true,
      },
    ];

    const createdUsers = [];
    for (const user of testUsers) {
      const res = await client.query(
        `INSERT INTO users (email, username, display_name, password_hash, role, email_verified, quota_used_bytes)
         VALUES ($1, $2, $3, $4, $5, $6, 0)
         ON CONFLICT (email) DO UPDATE SET
           role = EXCLUDED.role,
           display_name = EXCLUDED.display_name
         RETURNING id, username, email, role`,
        [
          user.email,
          user.username,
          user.display_name,
          defaultPasswordHash,
          user.role,
          user.email_verified,
        ],
      );
      createdUsers.push(res.rows[0]);
    }

    // 3. Seed Sample Tracks (if test artist exists)
    const artist = createdUsers.find((u) => u.username === 'testuser');
    const electronicGenre = (await client.query("SELECT id FROM genres WHERE name = 'Electronic'"))
      .rows[0];
    const rockGenre = (await client.query("SELECT id FROM genres WHERE name = 'Rock'")).rows[0];

    if (artist && electronicGenre && rockGenre) {
      console.log('Seeding sample tracks...');
      const sampleTracks = [
        {
          author_id: artist.id,
          title: 'Cybernetic Echoes',
          description: 'A deep electronic synthwave exploration.',
          genre_id: electronicGenre.id,
          audio_url: 'http://localhost:9000/media/sample1.mp3',
          audio_key: 'audio/sample1.mp3',
          cover_url: 'http://localhost:9000/media/sample1.jpg',
          cover_key: 'covers/sample1.jpg',
          size_bytes: 8452300,
          duration_seconds: 215,
          play_count: 42,
          like_count: 7,
        },
        {
          author_id: artist.id,
          title: 'Midnight Drive',
          description: 'Driving indie rock guitars and vintage drums.',
          genre_id: rockGenre.id,
          audio_url: 'http://localhost:9000/media/sample2.mp3',
          audio_key: 'audio/sample2.mp3',
          cover_url: 'http://localhost:9000/media/sample2.jpg',
          cover_key: 'covers/sample2.jpg',
          size_bytes: 9811200,
          duration_seconds: 248,
          play_count: 85,
          like_count: 14,
        },
      ];

      for (const track of sampleTracks) {
        const existing = await client.query(
          'SELECT id FROM tracks WHERE author_id = $1 AND title = $2',
          [track.author_id, track.title],
        );
        if (existing.rowCount === 0) {
          await client.query(
            `INSERT INTO tracks (
               author_id, title, description, genre_id,
               audio_url, audio_key, cover_url, cover_key,
               size_bytes, duration_seconds, play_count, like_count
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              track.author_id,
              track.title,
              track.description,
              track.genre_id,
              track.audio_url,
              track.audio_key,
              track.cover_url,
              track.cover_key,
              track.size_bytes,
              track.duration_seconds,
              track.play_count,
              track.like_count,
            ],
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('--- Database Seed Completed Successfully ---');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Database Seed Failed:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch(() => process.exit(1));
