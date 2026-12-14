import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const PORT = 3599;
const BASE = `http://127.0.0.1:${PORT}`;
const AUTH = 'Basic ' + Buffer.from('admin:test-pass').toString('base64');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'showproof-'));

const png = (r, g, b) => sharp({ create: { width: 800, height: 600, channels: 3, background: { r, g, b } } }).png().toBuffer();
const [beforePng, afterPng] = await Promise.all([png(120, 120, 120), png(40, 180, 60)]);

const server = spawn(process.execPath, ['--no-warnings', 'server.js'], {
  cwd: path.resolve(import.meta.dirname, '..'),
  env: { ...process.env, PORT: String(PORT), DATA_DIR: tmp, ADMIN_PASS: 'test-pass', DATABASE_URL: '', R2_ACCOUNT_ID: '', R2_ACCESS_KEY_ID: '', R2_SECRET_ACCESS_KEY: '', R2_BUCKET: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
server.stdout.on('data', (d) => (logs += d));
server.stderr.on('data', (d) => (logs += d));

const pairForm = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  f.set('before', new Blob([beforePng], { type: 'image/png' }), 'before.png');
  f.set('after', new Blob([afterPng], { type: 'image/png' }), 'after.png');
  return f;
};

try {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/')).ok) break; } catch {}
    if (i === 49) throw new Error('server never came up:\n' + logs);
    await new Promise((r) => setTimeout(r, 200));
  }

  // admin requires auth
  assert.equal((await fetch(BASE + '/admin')).status, 401);
  const admin = async () => (await fetch(BASE + '/admin', { headers: { Authorization: AUTH } })).text();

  // create business
  await fetch(BASE + '/admin/businesses', {
    method: 'POST', redirect: 'manual', headers: { Authorization: AUTH, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ name: 'Test Wash', city: 'Tampa', phone: '555-0100', email: 'owner@test.com' }),
  });
  let html = await admin();
  const row = html.split('<tr ').find((s) => s.includes('Test Wash'));
  const bizId = row?.match(/data-biz-id="(\d+)"/)?.[1];
  assert.ok(bizId, 'business created');
  const dropToken = row?.match(/\/drop\/([a-f0-9]+)/)?.[1];
  assert.ok(dropToken, 'drop token listed');

  // lead + fake honeypot lead must not create a row-visible body diff; events
  const lead = await fetch(BASE + '/api/public/test-wash/leads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Jo Lead', phone: '555-9999', service: 'Driveway', source: 'facebook' }),
  }).then((r) => r.json());
  assert.deepEqual(lead, { ok: true });
  await fetch(BASE + '/api/public/test-wash/events', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'quote_click' }),
  });

  // admin uploads a live pair
  await fetch(BASE + '/admin/transformations', {
    method: 'POST', redirect: 'manual', headers: { Authorization: AUTH },
    body: pairForm({ business_id: bizId, caption: 'Driveway — Tampa', status: 'live' }),
  });
  let api = await (await fetch(BASE + '/api/public/test-wash')).json();
  assert.equal(api.transformations.length, 1);
  assert.match(api.transformations[0].after, /\.webp$/);
  assert.match(api.transformations[0].afterThumb, /-thumb\.webp$/);

  // gallery page renders business + caption; image file actually served
  const page = await (await fetch(BASE + '/g/test-wash')).text();
  assert.match(page, /Test Wash/); assert.match(page, /Driveway — Tampa/); assert.match(page, /id="lead-form"/);
  assert.equal((await fetch(BASE + api.transformations[0].beforeThumb)).status, 200);

  // drop zone upload lands pending, then admin publish makes it live
  await fetch(`${BASE}/drop/${dropToken}`, { method: 'POST', redirect: 'manual', body: pairForm({ caption: 'Patio' }) });
  api = await (await fetch(BASE + '/api/public/test-wash')).json();
  assert.equal(api.transformations.length, 1, 'drop upload stays pending');
  html = await admin();
  const tid = html.match(/data-tid="(\d+)"/)?.[1];
  assert.ok(tid, 'pending item in admin');
  await fetch(`${BASE}/admin/transformations/${tid}/publish`, { method: 'POST', redirect: 'manual', headers: { Authorization: AUTH } });
  api = await (await fetch(BASE + '/api/public/test-wash')).json();
  assert.equal(api.transformations.length, 2, 'publish goes live');

  // admin shows lead + counts
  html = await admin();
  assert.match(html, /Jo Lead/); assert.match(html, /555-9999/); assert.match(html, /facebook/);
  assert.match(html, /\/ 1<\/td>|0 \/ 0 \/ 1/, 'quote_click counted');

  // widget serves shadow-DOM code
  const widget = await (await fetch(BASE + '/widget.js')).text();
  assert.match(widget, /attachShadow/); assert.match(widget, /data-business|dataset\.business/);

  console.log('PASS: auth, business, lead, events, upload+resize, gallery, drop zone -> publish, widget');
} finally {
  server.kill();
  await new Promise((r) => { server.once('exit', r); setTimeout(r, 3000); });
  await fs.rm(tmp, { recursive: true, force: true }).catch(() => console.log('note: temp dir left behind (file locked)'));
}
