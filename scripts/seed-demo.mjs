// One-off: give the seeded sample business two demo pairs (drawn placeholder
// scenes, not stock photos). Run once after first `npm start` boot creates the sample.
// Uses DATABASE_URL (Neon) when set, else the local SQLite file — same as the server.
import path from 'node:path';
import fs from 'node:fs';
import { createDb } from '../db.js';
import { processPair, setDb } from '../storage.js';

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(import.meta.dirname, '..', 'data');
const UPLOADS = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });
const db = await createDb({ sqlitePath: path.join(DATA_DIR, 'showproof.sqlite') });
setDb(db);
const biz = await db.get("SELECT * FROM businesses WHERE slug='sunshine-pressure-washing'");
if (!biz) { console.log('No sample business yet — start the server once first.'); process.exit(1); }
if (Number((await db.get('SELECT COUNT(*) c FROM transformations WHERE business_id=?', [biz.id]))?.c ?? 0) > 0) {
  console.log('Sample business already has photos — skipping.'); process.exit(0);
}

const scene = (label, top, bottom, labelColor) => Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/>
  </linearGradient></defs>
  <rect width="1200" height="900" fill="url(#g)"/>
  <rect y="620" width="1200" height="280" fill="${bottom}" opacity="0.55"/>
  <text x="600" y="480" font-family="sans-serif" font-size="110" font-weight="bold" fill="${labelColor}" text-anchor="middle">${label}</text>
</svg>`);

for (const [before, after, caption, service] of [
  [scene('BEFORE', '#8a7f70', '#5d554b', '#e8e2d9'), scene('AFTER', '#7dd3fc', '#fde68a', '#ffffff'), 'Driveway soft wash — Tampa', 'Driveway'],
  [scene('BEFORE', '#7a6a58', '#54483b', '#e8e2d9'), scene('AFTER', '#6ee7b7', '#fbbf24', '#ffffff'), 'Patio cleaning — Tampa', 'Patio'],
]) {
  const { before_url, after_url } = await processPair(before, after, UPLOADS);
  await db.run("INSERT INTO transformations (business_id, before_url, after_url, caption, service, status) VALUES (?,?,?, ?,?,'live')",
    [biz.id, before_url, after_url, caption, service]);
}
await db.close();
console.log('Demo pairs added to Sunshine Pressure Washing. View: /g/sunshine-pressure-washing');
