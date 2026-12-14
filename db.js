import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// One async adapter over two engines:
// - Postgres (Neon) when DATABASE_URL is set — production.
// - SQLite via node:sqlite otherwise — local dev, zero setup.
// Server code uses `?` placeholders and the SQLite datetime() idiom;
// the pg branch translates both (`?` -> $n, datetime('now',...) -> NOW() - INTERVAL).
// shortcut: dual-engine adapter so local one-click runs keep working without
// cloud credentials. Drop the SQLite branch once Neon is the only target.

const SQLITE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS businesses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, city TEXT DEFAULT '',
    service_area TEXT DEFAULT '', phone TEXT DEFAULT '', email TEXT DEFAULT '',
    avg_job_value REAL, accent_color TEXT DEFAULT '#0f766e',
    drop_token TEXT UNIQUE NOT NULL, is_preview INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS transformations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    before_url TEXT NOT NULL, after_url TEXT NOT NULL,
    caption TEXT DEFAULT '', service TEXT DEFAULT '',
    sort_order INTEGER DEFAULT 0, status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    name TEXT DEFAULT '', phone TEXT DEFAULT '', service TEXT DEFAULT '',
    address TEXT DEFAULT '', message TEXT DEFAULT '', source TEXT DEFAULT 'web',
    status TEXT DEFAULT 'new', created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    type TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_t_biz ON transformations(business_id, status);
  CREATE INDEX IF NOT EXISTS idx_e_biz ON events(business_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_l_biz ON leads(business_id, created_at);
`;

const PG_SCHEMA = `
  CREATE TABLE IF NOT EXISTS businesses (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, city TEXT DEFAULT '',
    service_area TEXT DEFAULT '', phone TEXT DEFAULT '', email TEXT DEFAULT '',
    avg_job_value DOUBLE PRECISION, accent_color TEXT DEFAULT '#0f766e',
    drop_token TEXT UNIQUE NOT NULL, is_preview BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS transformations (
    id SERIAL PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    before_url TEXT NOT NULL, after_url TEXT NOT NULL,
    caption TEXT DEFAULT '', service TEXT DEFAULT '',
    sort_order INTEGER DEFAULT 0, status TEXT DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS leads (
    id SERIAL PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    name TEXT DEFAULT '', phone TEXT DEFAULT '', service TEXT DEFAULT '',
    address TEXT DEFAULT '', message TEXT DEFAULT '', source TEXT DEFAULT 'web',
    status TEXT DEFAULT 'new', created_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS events (
    id SERIAL PRIMARY KEY,
    business_id INTEGER NOT NULL REFERENCES businesses(id),
    type TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS images (
    key TEXT PRIMARY KEY, data BYTEA NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_t_biz ON transformations(business_id, status);
  CREATE INDEX IF NOT EXISTS idx_e_biz ON events(business_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_l_biz ON leads(business_id, created_at);
`;

function toPgSql(sql) {
  let n = 0;
  return sql
    .replace("datetime('now','-30 days')", "(NOW() - INTERVAL '30 days')")
    .replace(/\?/g, () => `$${++n}`);
}

export async function createDb({ sqlitePath } = {}) {
  if (process.env.DATABASE_URL) {
    const url = process.env.DATABASE_URL;
    const pool = new pg.Pool({
      connectionString: url,
      ssl: /sslmode=/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    await pool.query(PG_SCHEMA);
    return {
      mode: 'postgres',
      all: async (sql, params = []) => (await pool.query(toPgSql(sql), params)).rows,
      get: async (sql, params = []) => (await pool.query(toPgSql(sql), params)).rows[0] ?? null,
      run: async (sql, params = []) => { await pool.query(toPgSql(sql), params); },
      close: () => pool.end(),
    };
  }
  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  const raw = new DatabaseSync(sqlitePath);
  raw.exec(SQLITE_SCHEMA);
  const norm = (params) => params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
  return {
    mode: 'sqlite',
    all: async (sql, params = []) => raw.prepare(sql).all(...norm(params)),
    get: async (sql, params = []) => raw.prepare(sql).get(...norm(params)) ?? null,
    run: async (sql, params = []) => { raw.prepare(sql).run(...norm(params)); },
    close: () => raw.close(),
  };
}

export const newToken = () => crypto.randomBytes(18).toString('hex');
export const slugify = (s) =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'business';
