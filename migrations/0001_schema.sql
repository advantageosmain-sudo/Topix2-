-- Topix2 D1 table setup.
-- Rebuilt from the SQL queries in src/index.js on 2026-12-20.
-- It was not exported from the live database, so column types and indexes
-- may differ from the live database. Do not run this against the live database.

CREATE TABLE IF NOT EXISTS towns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  boardType TEXT NOT NULL DEFAULT 'community'
);

CREATE TABLE IF NOT EXISTS counties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS board_counties (
  townId TEXT NOT NULL,
  countyId TEXT NOT NULL,
  PRIMARY KEY (townId, countyId)
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  townId TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS replies (
  id TEXT PRIMARY KEY,
  postId TEXT NOT NULL,
  body TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  townId TEXT NOT NULL,
  threadId TEXT NOT NULL,
  targetType TEXT NOT NULL,
  targetId TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  createdAt TEXT NOT NULL,
  resolvedAt TEXT
);

CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  occurredAt TEXT NOT NULL,
  type TEXT NOT NULL,
  actor TEXT NOT NULL,
  targetType TEXT,
  targetId TEXT,
  summary TEXT NOT NULL,
  townId TEXT
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  tokenHash TEXT PRIMARY KEY,
  csrfHash TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  expiresAt INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_town_created ON posts (townId, createdAt);
CREATE INDEX IF NOT EXISTS idx_replies_post ON replies (postId);
CREATE INDEX IF NOT EXISTS idx_reports_town ON reports (townId);
CREATE INDEX IF NOT EXISTS idx_activity_town ON activity (townId);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions (expiresAt);
CREATE INDEX IF NOT EXISTS idx_board_counties_county ON board_counties (countyId);
