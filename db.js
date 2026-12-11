import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

// shortcut: SQLite via node:sqlite (built into Node 24). Swap to Postgres by
// replacing this file's driver + `?` placeholders; SQL here is kept portable.
export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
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
  `);
  return db;
}

export const newToken = () => crypto.randomBytes(18).toString('hex');
export const slugify = (s) =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'business';
