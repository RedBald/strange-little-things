CREATE TABLE IF NOT EXISTS editor_invites (
  token_hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  session_hash TEXT UNIQUE,
  session_expires INTEGER
);

CREATE TABLE IF NOT EXISTS editor_photos (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  image BLOB NOT NULL,
  sold INTEGER NOT NULL DEFAULT 0 CHECK (sold IN (0, 1))
);

CREATE TABLE IF NOT EXISTS editor_sold (
  id TEXT PRIMARY KEY
);
