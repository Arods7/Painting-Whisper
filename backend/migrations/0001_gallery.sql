CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  revision INTEGER NOT NULL DEFAULT 1,
  needs_review INTEGER NOT NULL DEFAULT 1 CHECK(needs_review IN (0,1)),
  reviewed_json TEXT,
  published_json TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE media (
  storage_key TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id),
  bytes BLOB NOT NULL CHECK(length(bytes) BETWEEN 1 AND 1000000),
  content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX media_post ON media(post_id);
CREATE TABLE telegram_messages (
  channel_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  post_id TEXT NOT NULL REFERENCES posts(id),
  update_id INTEGER NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  file_id TEXT NOT NULL,
  media_key TEXT NOT NULL REFERENCES media(storage_key),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY(channel_id,message_id)
) STRICT;
CREATE INDEX telegram_post ON telegram_messages(post_id,message_id);
CREATE TABLE processed_updates (
  update_id INTEGER PRIMARY KEY,
  received_at TEXT NOT NULL
) STRICT;
CREATE INDEX published_posts ON posts(status,published_at DESC,id DESC);
