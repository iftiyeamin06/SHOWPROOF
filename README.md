# ShowProof

**Turn a local service business's before/after photos into a quote-ready gallery page — live in 48 hours, done for you.**

ShowProof generates a mobile-first proof gallery for each client (pressure washers first), with a one-tap call button and quote form, plus an embeddable slider widget for the client's own website. The owner does almost nothing: they send job photos through a private link, leads land in their inbox instantly, and you (the admin) publish photos and report results.

Full business plan: [SHOWPROOF-PLAN.md](SHOWPROOF-PLAN.md)

![Node](https://img.shields.io/badge/Node-%3E%3D22.5-339933) ![Express](https://img.shields.io/badge/Express-5-000000) ![License](https://img.shields.io/badge/license-private-lightgrey)

---

## Features

- **Hosted gallery** at `/g/:slug` — before/after comparison sliders, sticky call/quote bar, lead form, SEO + Open Graph meta, drag handles on touch and mouse
- **Embeddable widget** — one script tag, Shadow DOM so it can't break (or be broken by) the host site's CSS; works in a plain page or a WordPress Custom HTML block
- **Lead capture** — form submissions saved to the database and emailed to the business owner instantly (Resend), with honeypot spam trap and rate limiting
- **Click tracking** — page views, call clicks, and quote clicks per business, with 30-day counts in admin (this is what monthly reports are built on)
- **Client Drop Zone** — each business gets a private `/drop/<token>` link; the owner taps *Select Photos* on their phone, uploads a before/after pair, and it waits in your admin queue as `pending` until you hit Publish. No account or password for them to remember
- **Admin panel** (HTTP Basic auth, just you) — manage businesses, upload pairs, approve drop-zone photos, mark leads booked/lost, see 30-day counts per client
- **Image pipeline** — Sharp resizes to 1600px + 480px thumb, converts to WebP, strips EXIF/GPS location, 10MB upload cap

## Quick start

Requires **Node ≥ 22.5** (uses the built-in `node:sqlite`; developed on Node 24). No database or cloud accounts needed.

```bash
npm install
npm start                      # http://localhost:3000
node scripts/seed-demo.mjs     # optional: demo photos on the sample gallery
npm test                       # smoke test (throwaway DB + port)
```

1. Open the sample gallery: http://localhost:3000/g/sunshine-pressure-washing
   (seeded automatically on first boot, badged `PREVIEW`)
2. Open the admin: http://localhost:3000/admin — `admin` / `showproof-dev-change-me`
3. Create a business, upload a before/after pair, view its live gallery.

> ⚠️ The default admin password is for local dev only. Set `ADMIN_PASS` before deploying anywhere public.

## Environment variables

Copy [.env.example](.env.example) and launch with `node --env-file=.env server.js` (or set them in your host's dashboard — the app reads plain `process.env`).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `ADMIN_USER` / `ADMIN_PASS` | `admin` / `showproof-dev-change-me` | Admin login (Basic auth) |
| `DATABASE_URL` | — | Neon Postgres connection string (production DB). Unset = local SQLite file |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` | — | Cloudflare R2 credentials + bucket (production images). Unset = local disk |
| `R2_PUBLIC_BASE_URL` | — | Public bucket URL (`https://pub-xxxx.r2.dev`) or custom domain. Unset = app proxies images from the private bucket |
| `DATA_DIR` | `./data` | Local-dev only: SQLite DB + uploaded images when `DATABASE_URL`/R2 are unset |
| `UPLOAD_DIR` | `$DATA_DIR/uploads` | Override image location only |
| `RESEND_API_KEY` | — | Enables owner lead-alert emails; without it, leads are logged to the console |
| `MAIL_FROM` | `ShowProof <onboarding@resend.dev>` | Sender for lead alerts |

## How the pieces fit

| Route | What it does |
|---|---|
| `GET /g/:slug` | Public gallery page (server-rendered, SEO title `… — Before & After`) |
| `GET /widget.js` | Embeddable slider widget (vanilla JS + Shadow DOM) |
| `GET /api/public/:slug` | Public JSON: business info + live transformations (with thumb URLs) |
| `POST /api/public/:slug/leads` | Lead intake → DB + owner email. Rate-limited, honeypot-protected |
| `POST /api/public/:slug/events` | Beacons: `{type: "view" \| "call_click" \| "quote_click"}` |
| `GET /drop/:token` | Owner photo upload page (token link, no login) |
| `/admin` | Businesses, uploads, pending queue, leads, 30-day counts (Basic auth) |

**Lead payload** (JSON or form-encoded):

```json
{ "name": "Jo Lead", "phone": "555-9999", "service": "Driveway", "address": "12 Palm St", "message": "2-story...", "source": "facebook" }
```

Add `?src=facebook` (or `google`, `qr`) to a gallery link and the source is stamped on every lead from that visit — that's how monthly reports attribute leads.

**Embed the widget** on any site:

```html
<script src="https://your-domain.com/widget.js" data-business="sunshine-pressure-washing"></script>
```

## Project structure

```
server.js            routes, auth, rate limits, lead email
db.js                SQLite schema + helpers (node:sqlite)
storage.js           Sharp image pipeline + file storage
views/gallery.ejs    public gallery page
views/drop.ejs       client Drop Zone page
views/admin.ejs      admin panel
public/widget.js     embeddable widget
scripts/smoke.mjs    end-to-end smoke test (npm test)
scripts/seed-demo.mjs  demo photos for the sample business
SHOWPROOF-PLAN.md    business plan, pricing, outreach scripts, schedule
```

Data model (4 tables): `businesses` · `transformations` (before/after pairs, `pending`/`live`) · `leads` (`new`/`booked`/`lost`) · `events`. There is no users table in V1 — you're the only admin.

## Testing

```bash
npm test
```

Spawns the server on a temp DB/port and verifies: admin auth, business creation, lead intake, event counting, image upload/resize, gallery rendering, Drop Zone → pending → publish flow, and widget serving.

## Deployment

Data lives off-instance, so the free Render plan works: **Neon Postgres** for the database, **Cloudflare R2** for images. The repo's `render.yaml` blueprint matches this (free plan, no disk, Node 24 pinned, secrets prompted at apply time, never committed).

1. **Neon:** create a project at [neon.tech](https://neon.tech), copy the pooled connection string → `DATABASE_URL`.
2. **Cloudflare R2:** create bucket `showproof`; enable public access (r2.dev URL → `R2_PUBLIC_BASE_URL`, or leave private and the app proxies images); create an Object Read & Write API token for the bucket → `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=showproof`. No payment card for Cloudflare yet? Skip R2 for now: with only `DATABASE_URL` set, images are stored as blobs in Neon (persistent; mind the ~0.5 GB free quota) and adding the R2 vars later switches new uploads to R2 automatically.
3. **Render:** set those env vars plus `ADMIN_PASS` (delete `DATA_DIR` if present from earlier), then **Manual Deploy**. First boot creates the tables and seeds the sample business.
4. Open `/admin`, upload a real prospect's photos, send the preview link.

Note: switching from the old ephemeral setup starts a fresh database — sample/test data on the free instance is not migrated automatically.

## Deliberate shortcuts (V1)

Built for 1 hour/day, so two planned pieces are swapped for zero-setup equivalents — each is contained to one file:

| Plan said | V1 uses | Swap point |
|---|---|---|
| PostgreSQL | Neon Postgres via `pg` when `DATABASE_URL` set; SQLite fallback for local dev | `db.js` adapter (both engines behind one async interface) |
| Cloudflare R2 | R2 via AWS S3 SDK when `R2_*` set; local disk fallback for local dev | `storage.js` (both backends behind one interface) |

Explicitly skipped in V1 (per plan): self-serve signup/accounts, customer dashboard, billing portal (payment links instead), custom domains, themes/layouts, automated report generator, React.

## Troubleshooting

- **Admin password not applying?** The app doesn't auto-load `.env` — use `node --env-file=.env server.js` or set variables in your shell/host.
- **Sample gallery empty?** Start the server once (seeds the sample business), then run `node scripts/seed-demo.mjs`.
- **Lead emails not arriving?** They log to the server console until both `RESEND_API_KEY` and the business's owner email (admin → business) are set.
- **Port in use?** `PORT=3001 npm start` (PowerShell: `$env:PORT=3001; npm start`).

## License

Private. Built for ShowProof client work.
