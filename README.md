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
| `DATA_DIR` | `./data` | Holds the SQLite DB **and** uploaded images — point at a persistent disk in production |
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

The repo ships a [Render Blueprint](https://render.com/docs/blueprint-spec) (`render.yaml`): one web service (`npm install` / `npm start`), Node 24 pinned, a persistent disk mounted at `/data` with `DATA_DIR=/data` (without it, deploys wipe the DB and all photos). It uses the smallest paid plan (`0.5c-512mb`, ~\$7/mo + disk) because persistent disks aren't supported on free instances.

1. In the Render Dashboard: **New → Blueprint**, connect this GitHub repo, and apply.
2. When prompted, set `ADMIN_PASS` (add `RESEND_API_KEY` later under Environment when Resend is ready).
3. Open `/admin`, upload a real prospect's photos, send the preview link.

## Deliberate shortcuts (V1)

Built for 1 hour/day, so two planned pieces are swapped for zero-setup equivalents — each is contained to one file:

| Plan said | V1 uses | Swap point |
|---|---|---|
| PostgreSQL | SQLite via `node:sqlite` (built into Node) | `db.js` driver + `?` placeholders |
| Cloudflare R2 | Local disk under `DATA_DIR/uploads` | `storage.js` writes → S3 `PutObject` |

Explicitly skipped in V1 (per plan): self-serve signup/accounts, customer dashboard, billing portal (payment links instead), custom domains, themes/layouts, automated report generator, React.

## Troubleshooting

- **Admin password not applying?** The app doesn't auto-load `.env` — use `node --env-file=.env server.js` or set variables in your shell/host.
- **Sample gallery empty?** Start the server once (seeds the sample business), then run `node scripts/seed-demo.mjs`.
- **Lead emails not arriving?** They log to the server console until both `RESEND_API_KEY` and the business's owner email (admin → business) are set.
- **Port in use?** `PORT=3001 npm start` (PowerShell: `$env:PORT=3001; npm start`).

## License

Private. Built for ShowProof client work.
