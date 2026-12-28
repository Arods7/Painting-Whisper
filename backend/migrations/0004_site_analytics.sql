CREATE TABLE analytics_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
INSERT INTO analytics_meta(key,value) VALUES('enabled_at',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
CREATE TABLE analytics_daily (
  day TEXT PRIMARY KEY,
  views INTEGER NOT NULL CHECK(views>=0)
) STRICT;
CREATE TABLE analytics_pages (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL CHECK(views>=0),
  PRIMARY KEY(day,path)
) STRICT;
CREATE TABLE analytics_events (
  event_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX analytics_events_expiry ON analytics_events(created_at);
