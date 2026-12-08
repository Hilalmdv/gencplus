/**
 * Database layer.
 * - DATABASE_URL set (e.g. Neon in production) → real PostgreSQL via `pg`.
 * - DATABASE_URL empty (local dev) → embedded PGlite stored in ./.pgdata,
 *   so the demo runs without installing PostgreSQL.
 * Both speak the same SQL and use $1, $2 … parameters.
 */
import pg from "pg";

type Row = Record<string, any>;

interface Db {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

let db: Db | null = null;

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 5 });
    console.log("[db] PostgreSQL (DATABASE_URL)");
    return {
      async query(sql, params = []) {
        const res = await pool.query(sql, params as any[]);
        return res.rows;
      },
      async exec(sql) {
        await pool.query(sql);
      },
    };
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const dataDir = process.env.PGLITE_DIR || "./.pgdata";
  const lite = await PGlite.create(dataDir);
  console.log(`[db] Embedded PGlite (${dataDir}) — set DATABASE_URL to use real PostgreSQL`);
  return {
    async query(sql, params = []) {
      const res = await lite.query(sql, params as any[]);
      return res.rows as any[];
    },
    async exec(sql) {
      await lite.exec(sql);
    },
  };
}

export async function getDb(): Promise<Db> {
  if (!db) db = await connect();
  return db;
}

/** "50%" → "%50\%%": a search text for ILIKE in which % and _ are plain characters, not wildcards. */
export const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function query<T extends Row = Row>(sql: string, params: unknown[] = []) {
  return (await getDb()).query<T>(sql, params);
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  city          TEXT NOT NULL DEFAULT 'Bakı',
  bio           TEXT NOT NULL DEFAULT '',
  interests     TEXT[] NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  id          SERIAL PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category    TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at   TIMESTAMPTZ NOT NULL,
  city        TEXT NOT NULL DEFAULT 'Bakı',
  district    TEXT NOT NULL,
  place       TEXT NOT NULL DEFAULT '',
  group_size  INTEGER NOT NULL DEFAULT 1,   -- people already in the group (incl. organizer)
  spots       INTEGER NOT NULL,             -- how many more people are needed
  cost_azn    INTEGER NOT NULL DEFAULT 0,   -- approx. cost per person, 0 = free
  status      TEXT NOT NULL DEFAULT 'open', -- open | cancelled
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activities_starts_at_idx ON activities (starts_at);

CREATE TABLE IF NOT EXISTS participations (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, user_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id          SERIAL PRIMARY KEY,
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (activity_id, user_id)
);

-- Moderation
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';   -- user | admin
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS block_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
-- Goes up on every password change; a session carries the number it was issued with.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS hidden_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE activities ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';   -- organizer's contact, members only
ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

-- Every email the platform tries to send, with the outcome.
CREATE TABLE IF NOT EXISTS emails (
  id         SERIAL PRIMARY KEY,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  status     TEXT NOT NULL,              -- sent | failed | not_configured
  error      TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE emails ADD COLUMN IF NOT EXISTS html TEXT NOT NULL DEFAULT '';

-- "Forgot password" links. Only a hash of the token is stored; each link works once, for a short time.
CREATE TABLE IF NOT EXISTS password_resets (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  ip         TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- What admins did, and why.
CREATE TABLE IF NOT EXISTS moderation_log (
  id           SERIAL PRIMARY KEY,
  admin_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  admin_name   TEXT NOT NULL,
  action       TEXT NOT NULL,            -- block | unblock | delete_user | hide | unhide | delete_activity | resolve_report
  target_type  TEXT NOT NULL,            -- user | activity | report
  target_id    INTEGER NOT NULL,
  target_label TEXT NOT NULL,
  reason       TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Activity categories, managed by admins.
CREATE TABLE IF NOT EXISTS categories (
  key        TEXT PRIMARY KEY,           -- lowercase latin slug, also used as a CSS class
  label      TEXT NOT NULL,
  short      TEXT NOT NULL,
  hint       TEXT NOT NULL DEFAULT '',
  color      TEXT NOT NULL,              -- light theme
  color_dark TEXT NOT NULL,              -- dark theme
  icon       TEXT NOT NULL DEFAULT 'sparkles',
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Messages sent through the contact form.
CREATE TABLE IF NOT EXISTS contact_messages (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  topic      TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new', -- new | answered | archived
  reply      TEXT NOT NULL DEFAULT '',
  replied_by TEXT NOT NULL DEFAULT '',
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export async function migrate() {
  await (await getDb()).exec(SCHEMA);
}
