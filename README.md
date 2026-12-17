<!-- =============================================================
     FILE: README.md   (project root)
     PROJECT: Rotavo Motors
     =============================================================
     Purpose:
       Project overview, setup, security summary, deployment and
       operations notes for Rotavo Motors. Keep this file in step
       with .env.example and the code.
     ============================================================= -->

# Rotavo Motors

**Find the right car. Buy with confidence.**

Rotavo Motors is a full-stack vehicle marketplace for Kenya with buyer, seller/dealer and administrator workflows.

Live site: <https://rotavo-motors.web.app>

> The GitHub repository is still called `car-marketplace`. That is only the repository name; the product name everywhere users can see it is **Rotavo Motors**.

## What it does

- **Buyers:** search and filter vehicles, save favourites and searches, contact sellers, book viewings, bid in auctions, report suspicious listings.
- **Sellers and dealers:** create and manage listings with photos, receive enquiries, set viewing availability, run auctions, duplicate a listing, reuse quick replies, export their listings as CSV, change many prices at once, add team members, and set an "away until" notice.
- **Administrators:** moderate listings, users, reports, viewings and auctions, with a full audit log.
- **Everyone:** KES / USD display, in-app notifications, account security centre.

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, Vite, React Router 7, Tailwind CSS 4, Axios |
| Backend | Node.js, Express, Mongoose |
| Database | MongoDB |
| Images | Multer (memory) + Sharp (re-encode to WebP, strips metadata) |
| Hosting | Firebase Hosting (frontend), Render (API), S3-compatible bucket (photos) |

## Project layout

```
.env.example          every environment variable, documented
docker-compose.yml    local MongoDB and Redis (development only)
backend/
  src/app.js          API entry point and security middleware stack
  src/config/         environment validation, database
  src/controllers/    business logic
  src/middleware/     auth, CSRF, rate limits, uploads, validation, errors
  src/models/         Mongoose schemas
  src/routes/         API routes
  src/services/       tokens, sessions, two-factor, email, images, viewings
  src/jobs/           cron sweeps and development seed scripts (seedDemo.js)
  scripts/            makeEnv.js (local .env), createAdmin.js (first production admin)
  tests/              automated tests (npm test)
frontend/
  src/components/     Layout, Logo, VehicleCard, filters, shared form parts
  src/context/        AuthContext (sign-in state)
  src/pages/          public, buyer, seller and admin pages
  src/services/api.js the only place the browser talks to the API
  firebase.json       hosting config and security headers
```

## Security summary

| Area | What is in place |
|------|------------------|
| Passwords | bcrypt (cost 12); 10+ characters with upper, lower and a number, and not a common or guessable password (common words, keyboard runs, repeats, your own name or email); generic "Invalid credentials" error; timing-safe for unknown emails |
| Lockout | 5 failed sign-ins (password or two-factor) lock the account for 15 minutes |
| Sessions | Short-lived access cookie (15 min) plus a rotating refresh cookie. Refresh tokens are stored only as hashes. Re-using an old refresh token revokes the whole session family (theft detection). Up to 10 devices per user |
| Sign-out | Logout, sign out everywhere, per-device revoke; password change/reset ends all other sessions |
| Two-factor | TOTP authenticator codes (replay-protected), single-use backup codes, secrets encrypted at rest (AES-256-GCM). **Required for administrators** when `ADMIN_REQUIRE_MFA` is on (default in production) |
| CSRF | Every POST/PUT/PATCH/DELETE needs an allowed `Origin` and a signed double-submit token (`X-CSRF-Token`) |
| CORS | Exact origin allow-list from `CLIENT_URL`; never `*` |
| Headers | Helmet (strict API CSP, HSTS in production), `no-store` on API responses; the frontend sends its own CSP, HSTS, `X-Frame-Options` and more via `firebase.json` |
| Input | Request validation, `$`/`.` key stripping, small body limits, flat query-string parsing so database operators cannot be smuggled in a web address (guarded by a test) |
| Rate limits | Global and per route (auth, two-factor, password reset, refresh, uploads, enquiries, bookings, bids). A test fails if an open route that changes data has no limiter |
| Uploads | Type allow-list, size/count limits (tested with real uploads), decoded and re-encoded with Sharp, safe generated filenames |
| Auctions | A bid is accepted by one atomic conditional update; anti-sniping extensions; seller cannot bid on own auction |
| Viewings | Database-level slot keys prevent double booking; overlapping times rejected |
| Payments | **Disabled in code** until a real provider, signed webhooks, refunds and reconciliation exist |
| Reports | Only signed-in, verified, established accounts count; 3 separate trusted reports on a listing hold it for review automatically; reporters are never shown to sellers |
| Monitoring | A burst of server errors sends one alert email (`ALERT_EMAIL`); the alert holds no personal data |
| Error answers | In production an unexpected server error says only "Server error": no internal message, system code, details or stack |
| Account guessing | Sign-in and password-reset answers are the same whether or not an account exists |
| Account alerts | Email and in-app alerts for password and two-factor changes, backup-code use, new devices and lockouts; a "Recent activity" list on the Security page |
| Audit | Authentication events and admin actions are written to an append-only audit log |
| Privacy of answers | Public pages, buyers, sellers and administrators each get a cleaned view of listings, auctions, offers, viewings and enquiries: no fraud flags, photo fingerprints, full VIN, public phone numbers, administrator notes or hashed IP addresses. Automatic tests guard each view, and `npm run check:live` checks the public pages of the deployed site |

Rate limits are held in server memory by default. If you run more than one API instance, set `REDIS_URL` so they share counters through Redis.

## Run it locally

Requirements: Node.js 20 or newer and a MongoDB instance.

### Fastest way (Docker)

```bash
docker compose up -d          # MongoDB and Redis on localhost only
cd backend
npm install
npm run setup:env             # creates .env with random secrets and frontend/.env.local
npm run seed:demo             # admin, buyer, dealer + private seller, cars, one review
npm run dev                   # API on http://localhost:5000
# second terminal
cd frontend && npm install && npm run dev    # http://localhost:5173
```

`seed:demo` prints the password for the demo accounts once (`admin@`, `buyer@`, `dealer@`, `seller@rotavo.local`). The dealer page is at `/dealers/demo-motors`. `docker compose down -v` wipes the local data.

### Step by step

```bash
# 1. Configuration (project root)
cp .env.example .env
#    edit .env: set MONGODB_URI and three different long random secrets

# 2. Backend
cd backend
npm install
npm run dev                  # http://localhost:5000  (health: /api/health)

# 3. Frontend (second terminal)
cd frontend
npm install
echo "VITE_API_URL=http://localhost:5000/api" > .env.local
npm run dev                  # http://localhost:5173
```

### Create a development admin

```bash
cd backend
node src/jobs/seedUsers.js   # prints a one-time password; refuses to run in production
```

In production, register normally, then promote the account in MongoDB:

```js
db.users.updateOne({ email: "you@example.com" }, { $set: { role: "admin" } })
```

On first sign-in an administrator is sent to **Account → Security** to set up two-factor authentication before any admin page opens.

### Tests and checks

```bash
cd backend  && npm test          # backend tests
cd backend  && npm run check:secrets  # looks for passwords or keys committed by mistake
cd frontend && npm run lint      # code quality
cd frontend && npm test          # frontend tests
cd frontend && npm run build     # production build
cd frontend && npm run check:i18n  # English and Kiswahili texts match, and no page asks for a text that does not exist
```

Every command in the project, and whether it changes data, is listed in [`docs/COMMANDS.md`](docs/COMMANDS.md). Uptime monitoring is explained in [`docs/MONITORING.md`](docs/MONITORING.md). If the site is down, a secret leaks or an account is taken over, follow [`docs/INCIDENT_RESPONSE.md`](docs/INCIDENT_RESPONSE.md). How to report a security problem, what is protected and what data we keep is in [`docs/SECURITY.md`](docs/SECURITY.md).

### Emails sent on a schedule

Both go only to people who switched on "Also email me important alerts" and have a verified email, at most once a week each, and every email says how to stop. Both are on by default; to switch one off set the variable to `false` in the host's dashboard.

| Email | When | Variable |
|-------|------|----------|
| Seller digest (enquiries, offers, things needing attention) | Mondays 08:00 Nairobi | `SELLER_DIGEST_ENABLED` |
| Buyer digest (saved cars that dropped in price or sold) | Saturdays 09:00 Nairobi | `BUYER_DIGEST_ENABLED` |

## Deploying

### API (Render or similar)

Set every variable from `.env.example` in the host's dashboard. For production make sure:

- `NODE_ENV=production`
- `CLIENT_URL=https://rotavo-motors.web.app` (exact, HTTPS, no trailing slash)
- `COOKIE_SAMESITE=none` (the frontend and API are on different sites; cookies are then `Secure`)
- three **different** secrets of 32+ characters; `MFA_ENCRYPTION_KEY` set
- `STORAGE_DRIVER=s3` with the bucket details, because local disk is wiped on most hosts
- SMTP set, otherwise verification and password-reset emails cannot be delivered

After upgrading from an older version, run the one-off migration once:

```bash
cd backend && node scripts/backfillSlotKeys.js
```

### Frontend (Firebase Hosting)

```bash
cd frontend
npm run build
firebase deploy --only hosting
```

`frontend/firebase.json` sends the Content-Security-Policy. Its `connect-src` must list your API's origin. If the API moves, update it there too.

## Before you take real users or money

- [ ] Real backups of MongoDB and the photo bucket: run `npm run backup`, then `npm run backup:verify`, then `npm run restore:rehearse` (restores into a scratch database, never the live one) and keep the passing output
- [ ] Set `ALERT_EMAIL` and SMTP in the project-root `.env`, then run `npm run test:email` to prove a real message arrives
- [ ] Add an outside uptime check on `/api/health` and `/api/ready` (see `docs/MONITORING.md`)
- [ ] Run `npm run check:env` and `npm run check:live` against production and fix every warning
- [ ] Legal review of Terms and Privacy; confirm public contact details (`VITE_CONTACT_*`)
- [ ] Define what "Verified seller" means and what evidence an administrator checks before using that badge
- [ ] Do **not** switch on paid viewings or checkout until payment provider integration, signed webhook validation, idempotent state changes, refunds and reconciliation are built and tested

## Roadmap

Next: test paid promotions end to end with a real M-Pesa sandbox, SMS saved-search alerts, SEO landing pages, Kiswahili for the remaining notification texts, Kiswahili for the seller and admin pages and a legal-reviewed Kiswahili Terms and Privacy, and a native-speaker review of all Kiswahili text.

Already built: vehicle comparison, seller verification, in-app messaging with scam warnings, CSV bulk import, dealer pages and seller reviews, price offers, paid promotions (M-Pesa, `mock` provider for testing), price drops and "Best match" ranking, a seller price guide, email saved-search alerts, database backup and restore scripts, English and Kiswahili for the main buyer pages (including saved vehicles, notifications and messages), a signed-in Call / WhatsApp button for sellers who choose to share a number, a Share button, photo ordering, seller-stated vehicle history and inspection details, dealer team accounts (owner invites staff by email; staff manage listings but cannot promote, delete or see payments), duplicate listing, seller quick replies, CSV export of own listings, bulk price change, audit-log filter and CSV download, automatic hold after repeated trusted reports, server-error alert emails, stronger password rules, a public "usually replies within…" line, seller away mode, and Kiswahili for compare, offers, viewings, saved searches, account recovery and the public seller page, plus Kiswahili for server messages, notification titles, auction countdowns and browser-tab titles, a "server is waking up" notice, an "you are offline" notice, print-friendly pages, Add to Home screen support, accessibility fixes found with an automatic checker, a weekly email to buyers about saved cars, a secret scanner (`check:secrets`), an incident response guide, and the operations tools `check:env`, `check:live` (which also looks for private fields in the public pages), `test:email`, `backup:verify` and `restore:rehearse`, one-click unsubscribe links in the weekly emails, a security policy (`docs/SECURITY.md`), automatic tests for routes and for what each person can see, Privacy and Terms pages that match what the code does, account alerts and a recent-activity list on the Security page, a safety guide for buyers and sellers (Help page, linked from the home page, the contact panel and scam warnings in chat), and a test that keeps `.env.example` in step with the code.

<!-- =============================================================
     END OF FILE: README.md   (project root)
     PROJECT: Rotavo Motors
     ============================================================= -->