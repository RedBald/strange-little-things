CREATE TABLE IF NOT EXISTS editor_access_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  accessed_at INTEGER NOT NULL,
  is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1)),
  claimed_until INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER
);

CREATE INDEX IF NOT EXISTS editor_access_events_unsent
  ON editor_access_events (id) WHERE sent_at IS NULL;
