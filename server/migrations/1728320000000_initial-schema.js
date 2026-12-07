export const up = async (pgm) => {
  pgm.sql(`
    -- Extensions
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE EXTENSION IF NOT EXISTS "pg_trgm";

    -- Custom Enum Types
    DO $$ BEGIN
      CREATE TYPE user_role AS ENUM ('user', 'moderator', 'admin');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE report_target_type AS ENUM ('track', 'playlist');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE report_reason AS ENUM ('spam', 'copyright', 'offensive', 'other');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    DO $$ BEGIN
      CREATE TYPE report_status AS ENUM ('open', 'resolved', 'rejected');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    -- 9.1 Users
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) NOT NULL UNIQUE,
      username VARCHAR(30) NOT NULL UNIQUE,
      display_name VARCHAR(50) NOT NULL,
      password_hash VARCHAR(255) NULL,
      google_id VARCHAR(255) UNIQUE NULL,
      email_verified BOOLEAN NOT NULL DEFAULT false,
      avatar_url TEXT NULL,
      avatar_key TEXT NULL,
      role user_role NOT NULL DEFAULT 'user',
      quota_used_bytes BIGINT NOT NULL DEFAULT 0,
      is_banned BOOLEAN NOT NULL DEFAULT false,
      deleted_at TIMESTAMP WITH TIME ZONE NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));

    -- 9.2 Sessions
    CREATE TABLE IF NOT EXISTS sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      refresh_token_hash VARCHAR(255) NOT NULL,
      user_agent TEXT NULL,
      ip VARCHAR(45) NULL,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    -- 9.3 Password Resets
    CREATE TABLE IF NOT EXISTS password_resets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(255) NOT NULL,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      used_at TIMESTAMP WITH TIME ZONE NULL
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_token_hash ON password_resets(token_hash);

    -- 9.4 Genres
    CREATE TABLE IF NOT EXISTS genres (
      id SERIAL PRIMARY KEY,
      name VARCHAR(50) NOT NULL UNIQUE,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );

    -- 9.5 Tracks
    CREATE TABLE IF NOT EXISTS tracks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(100) NOT NULL,
      description TEXT NULL,
      genre_id INT NULL REFERENCES genres(id) ON DELETE SET NULL,
      cover_url TEXT NULL,
      cover_key TEXT NULL,
      audio_url TEXT NOT NULL,
      audio_key TEXT NOT NULL,
      size_bytes BIGINT NOT NULL,
      duration_seconds INT NOT NULL,
      play_count INT NOT NULL DEFAULT 0,
      like_count INT NOT NULL DEFAULT 0,
      is_hidden BOOLEAN NOT NULL DEFAULT false,
      deleted_at TIMESTAMP WITH TIME ZONE NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_tracks_author_id ON tracks(author_id);
    CREATE INDEX IF NOT EXISTS idx_tracks_genre_id ON tracks(genre_id);
    CREATE INDEX IF NOT EXISTS idx_tracks_created_at ON tracks(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tracks_play_count ON tracks(play_count DESC);
    CREATE INDEX IF NOT EXISTS idx_tracks_is_hidden ON tracks(is_hidden) WHERE is_hidden = false;

    -- Trigram indexes for text search
    CREATE INDEX IF NOT EXISTS idx_tracks_title_trgm ON tracks USING GIN (title gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS idx_tracks_description_trgm ON tracks USING GIN (description gin_trgm_ops);

    -- 9.6 Playlists
    CREATE TABLE IF NOT EXISTS playlists (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(100) NOT NULL,
      is_private BOOLEAN NOT NULL DEFAULT false,
      is_hidden BOOLEAN NOT NULL DEFAULT false,
      deleted_at TIMESTAMP WITH TIME ZONE NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_playlists_owner_id ON playlists(owner_id);

    -- 9.7 Playlist_Tracks
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlist_id UUID NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      position INT NOT NULL,
      added_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      PRIMARY KEY (playlist_id, track_id)
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_tracks_position ON playlist_tracks(playlist_id, position);

    -- 9.8 Likes
    CREATE TABLE IF NOT EXISTS likes (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, track_id)
    );
    CREATE INDEX IF NOT EXISTS idx_likes_user_id ON likes(user_id);
    CREATE INDEX IF NOT EXISTS idx_likes_track_id ON likes(track_id);

    -- 9.9 Plays
    CREATE TABLE IF NOT EXISTS plays (
      id BIGSERIAL PRIMARY KEY,
      track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      ip_hash VARCHAR(64) NULL,
      played_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_plays_track_id ON plays(track_id);
    CREATE INDEX IF NOT EXISTS idx_plays_user_id ON plays(user_id);
    CREATE INDEX IF NOT EXISTS idx_plays_played_at ON plays(played_at);

    -- 9.10 Reports
    CREATE TABLE IF NOT EXISTS reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type report_target_type NOT NULL,
      target_id UUID NOT NULL,
      reason report_reason NOT NULL,
      comment TEXT NULL,
      status report_status NOT NULL DEFAULT 'open',
      resolved_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_report_per_target UNIQUE (reporter_id, target_type, target_id)
    );
    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
    CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);

    -- Триграмні індекси для пошуку користувачів і плейлистів (ТЗ 8.1, картка 2.8).
    -- IF NOT EXISTS: міграція запускається при кожному старті й додає їх до наявних баз.
    CREATE INDEX IF NOT EXISTS idx_users_username_trgm ON users USING GIN (username gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS idx_users_display_name_trgm ON users USING GIN (display_name gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS idx_playlists_title_trgm ON playlists USING GIN (title gin_trgm_ops);

    -- Auto-update updated_at Trigger function
    CREATE OR REPLACE FUNCTION update_updated_at_column()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ language 'plpgsql';

    DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
    CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

    DROP TRIGGER IF EXISTS trg_tracks_updated_at ON tracks;
    CREATE TRIGGER trg_tracks_updated_at BEFORE UPDATE ON tracks FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

    DROP TRIGGER IF EXISTS trg_playlists_updated_at ON playlists;
    CREATE TRIGGER trg_playlists_updated_at BEFORE UPDATE ON playlists FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
  `);
};

export const down = async (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_playlists_updated_at ON playlists;
    DROP TRIGGER IF EXISTS trg_tracks_updated_at ON tracks;
    DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
    DROP FUNCTION IF EXISTS update_updated_at_column;

    DROP TABLE IF EXISTS reports CASCADE;
    DROP TABLE IF EXISTS plays CASCADE;
    DROP TABLE IF EXISTS likes CASCADE;
    DROP TABLE IF EXISTS playlist_tracks CASCADE;
    DROP TABLE IF EXISTS playlists CASCADE;
    DROP TABLE IF EXISTS tracks CASCADE;
    DROP TABLE IF EXISTS genres CASCADE;
    DROP TABLE IF EXISTS password_resets CASCADE;
    DROP TABLE IF EXISTS sessions CASCADE;
    DROP TABLE IF EXISTS users CASCADE;

    DROP TYPE IF EXISTS report_status;
    DROP TYPE IF EXISTS report_reason;
    DROP TYPE IF EXISTS report_target_type;
    DROP TYPE IF EXISTS user_role;
  `);
};
