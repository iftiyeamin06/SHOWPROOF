# ShowProof

Done-for-you before/after gallery pages for local service businesses.
Full plan: [SHOWPROOF-PLAN.md](SHOWPROOF-PLAN.md)

## Run locally

```bash
npm install
npm start            # http://localhost:3000
node scripts/seed-demo.mjs   # optional: demo photos on the sample gallery
npm test             # smoke test against a throwaway DB/port
```

- Sample gallery: `/g/sunshine-pressure-washing` (seeded on first boot, marked PREVIEW)
- Admin: `/admin` — default `admin` / `showproof-dev-change-me`. **Set `ADMIN_PASS` before deploying.**
- Client photo drop zone: `/drop/<token>` (token shown in admin next to each business)

## What works

- Hosted gallery `/g/:slug` — mobile-first before/after sliders, call bar, quote form, SEO/OG meta
- Embed widget: `<script src="/widget.js" data-business="SLUG"></script>` (Shadow DOM, works in a WP Custom HTML block)
- Public JSON `GET /api/public/:slug`, lead intake `POST /api/public/:slug/leads` (honeypot + rate limit), event beacons (view / call_click / quote_click)
- Lead alerts by email via Resend when `RESEND_API_KEY` + business email are set; otherwise leads log to the console
- Admin (Basic auth): businesses, before/after uploads, drop-zone pending queue + publish, leads with booked/lost status, 30-day counts
- Image pipeline: Sharp resize 1600px + 480px thumb, WebP, EXIF stripped, 10MB cap

## Deliberate shortcuts vs the plan

| Plan said | V1 uses | Swap point |
|---|---|---|
| PostgreSQL | SQLite (`node:sqlite`, built into Node 24) | `db.js` driver + placeholders |
| Cloudflare R2 | Local disk under `DATA_DIR/uploads` | `storage.js` writes → S3 `PutObject` |

Both swaps are contained so local dev needs zero cloud accounts. Before real clients on Render, either mount a persistent disk at `DATA_DIR=/data` or do the R2 swap — the default disk is ephemeral and deploys would wipe data.

## Deploy (Render sketch)

1. Web service: build `npm install`, start `npm start`, add a persistent disk mounted at `/data`, env `DATA_DIR=/data`, `ADMIN_PASS=...`, `RESEND_API_KEY=...`
2. First thing: open `/admin`, change nothing else — upload a real prospect's pair, send the preview.

## Skipped in V1 (per plan)

Self-serve signup/accounts, customer dashboard, billing portal (payment links instead), custom domains, themes, automated reports, React.
