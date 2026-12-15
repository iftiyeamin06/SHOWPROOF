import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb, newToken, slugify } from './db.js';
import { processPair, deleteImages, thumbOf, serveR2Image, serveBlobImage, setDb } from './storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const UPLOADS_DIR = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.join(DATA_DIR, 'uploads');

// On Render, a missing DATABASE_URL would silently fall back to ephemeral local
// SQLite and wipe data on redeploy — fail the deploy instead. (RENDER is set
// automatically by Render; NODE_ENV is not set in render.yaml.)
if ((process.env.RENDER || process.env.NODE_ENV === 'production') && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required in production — refusing to fall back to local SQLite');
}

// Postgres (Neon) when DATABASE_URL is set, SQLite file otherwise. See db.js.
const db = await createDb({ sqlitePath: path.join(DATA_DIR, 'showproof.sqlite') });
setDb(db); // enables Postgres-blob image storage when no R2 credentials are set

// Seed one sample business on first boot so the template is demoable instantly.
if (Number((await db.get('SELECT COUNT(*) c FROM businesses'))?.c ?? 1) === 0) {
  await db.run(`INSERT INTO businesses (name, slug, city, service_area, phone, email, avg_job_value, is_preview, drop_token)
    VALUES (?,?,?,?,?,?,?,?,?)`,
    ['Sunshine Pressure Washing', 'sunshine-pressure-washing', 'Tampa', 'Tampa Bay', '(813) 555-0100', '', 300, true, newToken()]);
}

const app = express();
app.set('view engine', 'ejs');
app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));
// sendBeacon/fetch text bodies: parse JSON sent as text/plain
app.use((req, res, next) => {
  if (req.is('text/plain') && typeof req.body === 'object' && !Object.keys(req.body).length) {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => { try { req.body = JSON.parse(raw || '{}'); } catch { req.body = {}; } next(); });
  } else next();
});
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));
// Private R2 bucket fallback: stream objects when no public base URL is set.
app.get('/uploads/:file', async (req, res) => {
  if (await serveBlobImage(req.params.file, res)) return;
  if (await serveR2Image(req.params.file, res)) return;
  res.status(404).send('Not found');
});
app.use('/widget.js', express.static(path.join(__dirname, 'public', 'widget.js'), {
  setHeaders: (res) => res.setHeader('Content-Type', 'application/javascript'),
}));
// The widget runs on customer sites (other origins) and fetches this API.
app.use('/api/public', (req, res, next) => { res.setHeader('Access-Control-Allow-Origin', '*'); next(); });

// --- tiny in-memory rate limiter (enough for one instance) ---
function rateLimit(max, windowMs = 60000) {
  const hits = new Map();
  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: 'slow down' });
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 10000) hits.clear();
    next();
  };
}

// --- admin auth: HTTP Basic, single admin ---
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'showproof-dev-change-me';
function requireAdmin(req, res, next) {
  const creds = Buffer.from(req.headers.authorization?.split(' ')[1] || '', 'base64').toString();
  const sep = creds.indexOf(':');
  const u = sep >= 0 ? creds.slice(0, sep) : creds;
  const p = sep >= 0 ? creds.slice(sep + 1) : '';
  if (u === ADMIN_USER && p === ADMIN_PASS) return next();
  res.setHeader('WWW-Authenticate', 'Basic realm="ShowProof Admin"');
  return res.status(401).send('Admin login required');
}

// --- uploads: memory buffer, real validation happens in Sharp ---
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype.startsWith('image/')),
});
const pairUpload = upload.fields([{ name: 'before', maxCount: 1 }, { name: 'after', maxCount: 1 }]);
function pairMiddleware(req, res, next) {
  pairUpload(req, res, (err) => {
    if (err) return res.status(400).send(err.code === 'LIMIT_FILE_SIZE' ? 'File over 10MB' : 'Upload failed');
    if (!req.files?.before?.[0] || !req.files?.after?.[0]) return res.status(400).send('Before and after photos both required');
    next();
  });
}

// --- helpers ---
const bizBySlug = (slug) => db.get('SELECT * FROM businesses WHERE slug=?', [slug]);
const bizById = (id) => db.get('SELECT * FROM businesses WHERE id=?', [id]);
const sanitizeColor = (c) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#0f766e';
const clean = (v, n = 500) => String(v ?? '').trim().slice(0, n);
const wantsJson = (req) => (req.headers.accept || '').includes('application/json') || req.is('application/json');

async function savePair(req, businessId, status) {
  const { before_url, after_url } = await processPair(
    req.files.before[0].buffer, req.files.after[0].buffer, UPLOADS_DIR);
  await db.run(`INSERT INTO transformations (business_id, before_url, after_url, caption, service, status)
    VALUES (?,?,?,?,?,?)`,
    [businessId, before_url, after_url, clean(req.body.caption, 200), clean(req.body.service, 100), status]);
}

async function notifyOwner(biz, lead) {
  const text = [
    `New quote request for ${biz.name} (${lead.source}):`,
    `Name: ${lead.name}`, `Phone: ${lead.phone}`,
    lead.service && `Service: ${lead.service}`, lead.address && `Address: ${lead.address}`,
    lead.message && `Message: ${lead.message}`,
    ``, `Reply fast — call/text ${lead.phone} with your quote.`,
  ].filter(Boolean).join('\n');
  if (!process.env.RESEND_API_KEY || !biz.email) {
    console.log(`[lead email skipped: no RESEND_API_KEY or business email]\n${text}`);
    return;
  }
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'ShowProof <onboarding@resend.dev>', to: biz.email, subject: `New quote request — ${biz.name}`, text }),
  }).catch((e) => console.error('lead email failed:', e.message));
}

// --- home: list of live/preview galleries ---
app.get('/', async (req, res) => {
  const businesses = await db.all('SELECT * FROM businesses ORDER BY name');
  const cards = businesses.map((b) => `<a class="card" href="/g/${b.slug}"><span class="nm">${b.name}</span><span class="ct">${b.city || ''}</span></a>`).join('');
  res.type('html').send(`<!doctype html><title>ShowProof</title><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      *{box-sizing:border-box}body{margin:0;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#101828;background:#f4f6f8}
      header{background:linear-gradient(135deg,#0f766e,#134e4a);color:#fff;padding:44px 20px 34px;text-align:center}
      header h1{margin:0 0 6px;font-size:32px;letter-spacing:-.02em}header p{margin:0;opacity:.9}
      main{max-width:640px;margin:0 auto;padding:22px 14px}.card{display:flex;justify-content:space-between;align-items:center;gap:12px;background:#fff;border-radius:14px;box-shadow:0 1px 3px rgba(16,24,40,.07),0 8px 24px rgba(16,24,40,.06);padding:18px 20px;margin-bottom:12px;text-decoration:none;color:#101828}
      .card:hover{transform:translateY(-1px)}.nm{font-weight:800}.ct{color:#667085;font-size:14px;white-space:nowrap}.empty{color:#667085;text-align:center}
    </style>
    <header><h1>ShowProof</h1><p>Before/after galleries for local service businesses.</p></header>
    <main>${cards || '<p class="empty">No businesses yet. <a href="/admin">Open admin</a></p>'}</main>`);
});

// --- hosted gallery page ---
app.get('/g/:slug', async (req, res) => {
  const biz = await bizBySlug(req.params.slug);
  if (!biz) return res.status(404).send('Gallery not found');
  const items = await db.all(`SELECT * FROM transformations WHERE business_id=? AND status='live' ORDER BY sort_order, id DESC`, [biz.id]);
  res.render('gallery', {
    biz: { ...biz, tel: biz.phone.replace(/[^+\d]/g, '') },
    items, thumbOf, sent: req.query.sent === '1',
  });
});

// --- public JSON + leads + beacons ---
app.get('/api/public/:slug', async (req, res) => {
  const biz = await bizBySlug(req.params.slug);
  if (!biz) return res.status(404).json({ error: 'not found' });
  const items = (await db.all(`SELECT * FROM transformations WHERE business_id=? AND status='live' ORDER BY sort_order, id DESC`, [biz.id]))
    .map((t) => ({
      before: t.before_url, after: t.after_url,
      beforeThumb: thumbOf(t.before_url), afterThumb: thumbOf(t.after_url),
      caption: t.caption, service: t.service,
    }));
  res.json({
    business: { name: biz.name, city: biz.city, phone: biz.phone, accentColor: biz.accent_color },
    transformations: items,
  });
});

app.post('/api/public/:slug/leads', rateLimit(10), async (req, res) => {
  const biz = await bizBySlug(req.params.slug);
  if (!biz) return res.status(404).json({ error: 'not found' });
  if (req.body.website) return res.json({ ok: true }); // honeypot
  const lead = {
    business_id: biz.id, name: clean(req.body.name, 120), phone: clean(req.body.phone, 40),
    service: clean(req.body.service, 100), address: clean(req.body.address, 200),
    message: clean(req.body.message, 1000), source: clean(req.body.source, 40) || 'web',
  };
  if (!lead.name || !lead.phone) return res.status(400).json({ error: 'name and phone required' });
  await db.run(`INSERT INTO leads (business_id,name,phone,service,address,message,source) VALUES (?,?,?,?,?,?,?)`,
    [lead.business_id, lead.name, lead.phone, lead.service, lead.address, lead.message, lead.source]);
  await notifyOwner(biz, lead);
  if (wantsJson(req)) return res.json({ ok: true });
  return res.redirect(`/g/${biz.slug}?sent=1#quote`);
});

app.post('/api/public/:slug/events', rateLimit(120), async (req, res) => {
  const biz = await bizBySlug(req.params.slug);
  if (!biz || !['view', 'call_click', 'quote_click'].includes(req.body.type)) return res.status(400).json({ error: 'bad event' });
  await db.run('INSERT INTO events (business_id, type) VALUES (?,?)', [biz.id, req.body.type]);
  res.json({ ok: true });
});

// --- client drop zone (token link, no login) ---
app.get('/drop/:token', async (req, res) => {
  const biz = await db.get('SELECT * FROM businesses WHERE drop_token=?', [req.params.token]);
  if (!biz) return res.status(404).send('Link not found or expired');
  res.render('drop', { biz, sent: req.query.sent === '1' });
});
app.post('/drop/:token', rateLimit(20), pairMiddleware, async (req, res) => {
  const biz = await db.get('SELECT * FROM businesses WHERE drop_token=?', [req.params.token]);
  if (!biz) return res.status(404).send('Link not found or expired');
  try { await savePair(req, biz.id, 'pending'); }
  catch { return res.status(400).send('Could not read those images. Please try JPG/PNG photos.'); }
  res.redirect(`/drop/${req.params.token}?sent=1`);
});

// --- admin ---
app.get('/admin', requireAdmin, async (req, res) => {
  const businesses = [];
  for (const b of await db.all('SELECT * FROM businesses ORDER BY name')) {
    const counts = { view: 0, call_click: 0, quote_click: 0 };
    for (const r of await db.all(`SELECT type, COUNT(*) n FROM events WHERE business_id=? AND created_at >= datetime('now','-30 days') GROUP BY type`, [b.id]))
      counts[r.type] = Number(r.n);
    businesses.push({ ...b, counts });
  }
  const pending = await db.all(`SELECT t.*, b.name biz_name FROM transformations t JOIN businesses b ON b.id=t.business_id WHERE t.status='pending' ORDER BY t.id DESC`);
  const live = await db.all(`SELECT t.*, b.name biz_name FROM transformations t JOIN businesses b ON b.id=t.business_id WHERE t.status='live' ORDER BY t.id DESC`);
  const leads = await db.all(`SELECT l.*, b.name biz_name FROM leads l JOIN businesses b ON b.id=l.business_id ORDER BY l.id DESC LIMIT 100`);
  res.render('admin', { businesses, pending, live, leads, thumbOf, error: req.query.error || '' });
});

app.post('/admin/businesses', requireAdmin, async (req, res) => {
  let slug = slugify(req.body.slug || req.body.name);
  if (await bizBySlug(slug)) slug = `${slug}-${Date.now() % 100000}`;
  await db.run(`INSERT INTO businesses (name,slug,city,service_area,phone,email,avg_job_value,accent_color,is_preview,drop_token)
    VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [clean(req.body.name, 120), slug, clean(req.body.city, 80), clean(req.body.service_area, 120),
      clean(req.body.phone, 40), clean(req.body.email, 120), parseFloat(req.body.avg_job_value) || null,
      sanitizeColor(req.body.accent_color), req.body.is_preview ? true : false, newToken()]);
  res.redirect('/admin');
});

app.post('/admin/businesses/:id/delete', requireAdmin, async (req, res) => {
  const biz = await bizById(req.params.id);
  if (biz) {
    for (const t of await db.all('SELECT * FROM transformations WHERE business_id=?', [biz.id]))
      await deleteImages(UPLOADS_DIR, t.before_url, t.after_url);
    await db.run('DELETE FROM transformations WHERE business_id=?', [biz.id]);
    await db.run('DELETE FROM leads WHERE business_id=?', [biz.id]);
    await db.run('DELETE FROM events WHERE business_id=?', [biz.id]);
    await db.run('DELETE FROM businesses WHERE id=?', [biz.id]);
  }
  res.redirect('/admin');
});

app.post('/admin/transformations', requireAdmin, pairMiddleware, async (req, res) => {
  const biz = await bizById(req.body.business_id);
  if (!biz) return res.status(400).send('Pick a business');
  try { await savePair(req, biz.id, req.body.status === 'pending' ? 'pending' : 'live'); }
  catch { return res.status(400).send('Could not read those images. Please try JPG/PNG photos.'); }
  res.redirect('/admin');
});

app.post('/admin/transformations/:id/publish', requireAdmin, async (req, res) => {
  await db.run("UPDATE transformations SET status='live' WHERE id=?", [req.params.id]);
  res.redirect('/admin');
});
app.post('/admin/transformations/:id/delete', requireAdmin, async (req, res) => {
  const t = await db.get('SELECT * FROM transformations WHERE id=?', [req.params.id]);
  if (t) await deleteImages(UPLOADS_DIR, t.before_url, t.after_url);
  await db.run('DELETE FROM transformations WHERE id=?', [req.params.id]);
  res.redirect('/admin');
});

app.post('/admin/leads/:id/status', requireAdmin, async (req, res) => {
  if (['new', 'booked', 'lost'].includes(req.body.status))
    await db.run('UPDATE leads SET status=? WHERE id=?', [req.body.status, req.params.id]);
  res.redirect('/admin');
});

app.use((req, res) => res.status(404).send('Not found'));
app.use((err, req, res, next) => { console.error(err); res.status(500).send('Something broke'); });

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`ShowProof listening on ${PORT} (db: ${db.mode}, data: ${DATA_DIR})`));
