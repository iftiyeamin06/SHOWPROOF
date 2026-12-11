# ShowProof — Fast-Money Execution Plan (1 hr/day)

**One-line offer:** "We turn your Facebook before/after photos into a quote-ready gallery page, live in 48 hours — done for you."
**Niche (start with ONE):** Pressure washing companies in FL / TX / AZ / GA (year-round, photo-driven marketing, weak websites)
**Price:** $99 setup for first 3 founding clients, then $149 setup + $49/mo. Annual $490 after month 2.
**Goal:** First paid deposits within ~30 active days at 1 hr/day; 2–3 live clients soon after. Zero deposits after 60 quality previews = pivot trade, not more features.
**Stack:** Node.js + Express + PostgreSQL + EJS (SSR) + vanilla JS widget, Render + Cloudflare R2 + Resend. Target infra <$50/mo. No React in V1.

**Core principle:** Sell the done-for-you setup first, build the minimum product second. You are the admin for the first 5 clients. No self-serve signup, no customer dashboard, no billing portal in V1.

**Operating constraints (non-negotiable):** Night shifts, health limits, **max 1 hour/day**. The plan is sequenced for one focused hour — batch tasks, hard stop at 60 minutes, no scope that only works at 4 hrs/day. 3 quality personalized Looms/day beats 20 rushed ones.

---

## 1. V1 Scope (build only this)

### Build
- Hosted proof page: `GET /g/:slug` (SSR, mobile-first, SEO title "[Service] in [City] — Before & After")
- Embeddable slider widget: `GET /widget.js` (vanilla JS, Shadow DOM, lazy load, fetches JSON)
- Public JSON: `GET /api/public/:slug` + `POST /api/public/:slug/leads` + click beacons
- Lead form (name, phone, service, address, message) -> saved to DB + emailed to owner instantly
- CTA tracking: page views, call clicks, quote clicks -> 30-day counts per client
- Admin page (HTTP Basic auth, you only): upload before/after pairs, manage businesses, view leads + counts, mark lead booked/lost, approve pending photos
- **Client Drop Zone** (`/drop/:token`): owner opens a private link on their phone, taps Select Photos, uploads — no account/password to remember (unguessable per-client token, rate-limited, image-only, size-capped). Uploads land as `pending`; you click Publish in admin. Messenger is fine for clients #1–3, but do not let 15 clients' photos live in personal chats.
- Image pipeline: Sharp resize (1600px + 480px thumb), strip EXIF, target <300KB per image. (Shortcut if time-starved: Cloudinary unsigned upload + auto WebP/resize instead of writing the pipeline — pick ONE path in the first build session, don't build both.)

### Explicitly skip in V1
Self-serve signup/accounts, customer dashboard, React app, pricing calculator (owner sets price from the lead), billing portal (use payment links), custom domains, multiple layouts/themes, **automated report generator** (manual copy-from-admin report until ~8 clients; automation at 1 hr/day costs more hours than it saves before that).

## 2. Database Schema (4 tables)

```sql
businesses (
  id, name, slug UNIQUE, city, service_area, phone,
  avg_job_value, accent_color, drop_token UNIQUE, is_preview BOOLEAN, created_at
)
transformations (
  id, business_id FK, before_url, after_url,
  caption, service, sort_order, status ('pending'|'live'), created_at
)
leads (
  id, business_id FK, name, phone, service, address,
  message, source, status ('new'|'booked'|'lost'), created_at
)
events (
  id, business_id FK, type ('view'|'call_click'|'quote_click'), created_at
)
```

No users table in V1 — single admin (you) via Basic auth.

## 3. Build Order (Days 1–3, parallel to prospecting)

1. Render web service + managed Postgres; R2 bucket; Resend account. Env vars set.
2. Schema + seed one sample business.
3. `GET /g/:slug` SSR page: gallery grid/slider, call button, quote form, SEO meta + alt text.
4. `widget.js`: creates container from `data-business="slug"`, Shadow DOM, fetches `/api/public/:slug`, renders before/after slider.
5. Lead endpoint + owner email notification (email includes one-tap call/text reply template). Honeypot field + basic rate limit.
6. Event beacons for view/call/quote clicks.
7. Admin upload page (Basic auth): create business, upload pairs, preview toggle, leads list, 30-day event counts, lead status update.
8. Client Drop Zone (`/drop/:token`): mobile file-select page -> uploads stored as `pending` transformations -> admin Publish makes them live. Image-only, 10MB cap, rate limit.
9. Deploy; test: page speed on mobile, lead email arrives, events increment, drop-zone upload + publish works, widget embeds on a plain HTML test page and a WordPress Custom HTML block.

## 4. Days 1–21 Schedule

### Week 1 (7 one-hour sessions) — Skeleton + prospect list
- Sessions 1–5: build items 1–7 above with a sample business (one slice per hour, hard stop).
- Session 6: item 8 (Drop Zone) + deploy test.
- Session 7: build a 60-prospect sheet: Google Maps searches ("pressure washing Tampa", Houston, Phoenix, Orlando, Jacksonville...), Facebook before/after posts in last 30 days.
- Qualify: ≥2 transformation posts/month, phone visible, FB/Google profile active, NO gallery on current site, not a franchise, not fully booked out on referrals.
- Sheet columns: business, city, phone, FB link, website, last post date, preview URL, DM date, reply, follow-ups, status.

> **Day-1 shortcut note:** a generic hardcoded React demo (fake business, stock photos) is a fine portfolio mock, but it is *not* the selling asset. Closes come from a preview with **their own photos**. So build the reusable template once, then per-prospect previews are just new rows + photos. Do not hand-rebuild a demo per prospect.

### Weeks 2–5 — Outreach sprint (the real work), 1 hr/day
Daily hour, split by day type (never all three in one day):
- **Outreach days (3x/week):** 3 personalized previews + Looms (20 min each) — quality over volume.
- **Follow-up days (2x/week):** replies, Day-3/Day-7 follow-ups, payment-link sends.
- **Delivery/ops days (2x/week):** client delivery, photo publishes, reports — protected by the Drop Zone + admin counts, no Messenger archaeology.

Target: ~60 quality previews over ~3 outreach weeks. For each: create preview rows from their public job photos (PREVIEW badge via `is_preview`), captions like "Driveway soft wash — Tampa". Get explicit publishing permission at intake before going live.

60–90s Loom structure: their best post -> open their preview -> click Get-a-quote live -> "live on your site/FB/Google in 48h."

**Initial DM:**
> Hi [Name] — saw your [driveway] transformation post. I mocked up a gallery page from your photos with a quote button, so people coming from Facebook/Google see proof and can request a quote in one tap: [preview link]. I can personalize it with your logo/phone and your 10 best jobs, live in 48 hours — $99 setup (founding) + $49/mo, cancel anytime, photos removed on request. Want me to do it?

**Qualifying question (ask early):** "Where do most quote requests come from right now?" — ads/Google-profile businesses are buyers; pure referral businesses are skips.

**Follow-up Day 3:** "Quick bump — preview above, I remove mockups Friday."
**Follow-up Day 7:** "Should I delete the preview, or personalize it with your logo/phone?"

On a yes: send the payment link (Lemon Squeezy or Stripe) in the DM thread. **Money before customization work.**

### On deposit — 48-hour concierge delivery checklist
- [ ] Intake (5 questions, DM/form): logo file, phone, service area, average job value, "these are your job photos — OK to publish?"
- [ ] Import 10–15 best transformations; captions with service + city; remove preview badge; set accent color/phone
- [ ] Test lead form end-to-end (confirm owner email arrives); test call/quote tracking
- [ ] Install widget (site embed / WP Custom HTML) or deliver hosted link if no site
- [ ] Add gallery link to Facebook About + Google Business Profile "website" field
- [ ] Generate QR code PNG for truck/invoices; send to owner
- [ ] Source-tag links (`?src=facebook`, `?src=google`, `?src=qr`) so reports attribute leads
- [ ] Delivery Loom + message: "It's live. Bookmark your photo upload link [drop zone]: tap Select Photos after each job and I'll publish new ones free."

## 5. Retention System (starts Day 7 per client)

Retention = owner sees leads + fresh photos, does almost zero work.

| When | Action |
|------|--------|
| Day 7 | Mini report, even if small: "3 quote clicks already" |
| Every 2 weeks | Photo refresh: "Any new transformations? Send 2 photos here, I'll add them free" — or pull from their FB page yourself (with permission) |
| 3 days after each lead | Outcome check: "Did [Name] book? Reply Y/N" -> update `leads.status` |
| Monthly | Full report (below) |
| Month 2 | Annual offer ($490/yr) backed by report data |
| Off-season | Pause offer: "$9/mo winter pause — page, QR codes and rankings stay live" |

**Monthly report message:**
> "[Month] update for [Business]: Gallery viewed 86 times · 11 tapped Call/Get Quote · 4 leads came in · I added 6 new transformations. Est. lead value ~$1,200 (4 leads × your $300 avg job). Reply BOOKED with a number if any closed."

Rules: label values "estimated," headline clicks+leads (honest numbers), founding price locked while subscribed, originals exportable anytime.

**Churn save play** (trigger: 0 leads/clicks in 30d, no photo replies in 60d, ignoring reports):
1. Add the link in one more place / make CTA more prominent (free, 15 min)
2. Loom showing their page/views trend
3. Offer the $9 pause instead of cancellation

## 6. Gates and Pivots

| Checkpoint (at 1 hr/day) | Pass | Fail action |
|------------|------|-------------|
| After ~30 previews (~2 outreach weeks) | ≥3 replies, real conversations | Fix script + prospect quality; keep sending |
| After ~60 previews | ≥1 paid deposit | Pivot trade: auto detailing, SAME template, 3 more outreach weeks |
| First 2–3 clients retained 60 days | Reports show clicks/leads | Fix placement (FB/Google/QR links) before adding features |
| After 5 clients | Build Phase 2 items below | — |

## 7. Phase 2 (Weeks 4–12, only after paying clients)

- Automated monthly report generator/email (build at ~8 clients, when manual reports exceed ~1 hr/month total — before that, copy counts from admin into the template)
- Owner accounts/dashboard only if a client explicitly asks and pays — Drop Zone token links cover the rest
- Widget options only if asked (accent exists; maybe grid toggle)
- Estimator-lite only if 3+ clients ask: service selector -> structured lead, owner quotes the price
- Second trade (auto detailing) reusing the template; agency tier $99/mo for web freelancers after 10 direct clients

**90-day target if gates pass:** 15–25 clients ≈ $735–$1,225/mo recurring + setup fees.

## 8. Budget

| Item | Cost |
|------|------|
| Render web + Postgres | ~$7–25/mo |
| Cloudflare R2 (10GB free, free egress) | $0 |
| Resend (3k emails/mo free) | $0 |
| Domain | ~$12/yr |
| **Total** | **< $50/mo** |

## 9. Weekly Cadence (1 hr/day hard cap)

- Mon/Wed/Fri: outreach hour — 3 previews + Looms
- Tue/Thu: follow-ups, replies, payment links
- Sat: delivery/ops — publishes from Drop Zone queue, lead outcome checks
- Sun: reports (copy admin counts into template) + update funnel sheet (previews -> replies -> deposits -> live), review script
- Hard stop at 60 minutes. A missed day is fine; a 3-hour burnout binge is not rediscovered as "catching up."

## 10. Risks / Watch-outs

- Traffic attribution: a gallery with no tracked leads churns. Events + lead email + monthly report are retention infrastructure, not extras.
- Low-traffic owners churn regardless — qualify (ads/Google profile/active posting) before building their preview.
- Seasonal dips: warm-state targeting + pause offer + annual push.
- Photo rights: get plain-English publishing permission at intake; strip EXIF; remove images on request.
- No fake reviews, no review gating, no invented numbers in reports.
- Outreach is the bottleneck: at 1 hr/day that's ~3 quality Looms on outreach days — protect the hour for previews/follow-ups, batch everything else.
- Messenger becomes unmanageable past ~5 clients — Drop Zone from day one (token link, pending queue) prevents photo loss without building client accounts.
- Report automation is a trap at low client counts: manual reports until ~8 clients, automated generator only when manual reporting actually eats the hour.

## Immediate next sessions (1 hr each)

1. **Session 1:** Prospect sheet — first 15 FL/TX pressure washers who posted a before/after this month, qualified per Section 4.
2. **Sessions 2–6:** Scaffold slices: schema -> R2/Sharp (or Cloudinary shortcut) -> `/g/:slug` sample page -> lead form + events -> admin. Deploy after each slice.
3. **Session 7:** Drop Zone upload + publish test; build preview #1 from a real prospect's photos; record and send Loom #1.
