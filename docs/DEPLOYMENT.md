<!--
=============================================================
FILE: docs/DEPLOYMENT.md
PROJECT: Rotavo Motors
=============================================================
Purpose:
  Step-by-step guide to putting the Rotavo Motors backend into
  production, plus a launch checklist and the known limits.
=============================================================
-->

# Rotavo Motors: deployment guide

The web app is on Firebase Hosting (`https://rotavo-motors.web.app`). The API is a Node/Express server (for example on Render) talking to MongoDB (for example Atlas) and an S3-compatible bucket for photos.

Everything below is for the **API** unless it says otherwise.

---

## 1. Before you deploy

You need:

| Thing | Why |
|---|---|
| A MongoDB database (Atlas or other) | Stores everything. Create a database user for the app only. |
| An S3-compatible bucket (Cloudflare R2, AWS S3, Backblaze B2) | Stores listing photos. The server's own disk is wiped on most hosts, so photos would vanish. |
| An email provider (SMTP) | Sends email verification, password reset and security alerts. |
| A host for the API (Render, Railway, a VPS) | Runs `npm start`. |

---

## 2. Environment variables

Set these in your host's dashboard. Never commit a real `.env` file. Every variable is explained in `.env.example`.

**Generate each secret separately** (all different, at least 32 characters):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Must be set in production**

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | whatever the host gives you (often set for you) |
| `CLIENT_URL` | `https://rotavo-motors.web.app` (exact origin, no trailing slash; comma separate several) |
| `MONGODB_URI` | your connection string |
| `JWT_ACCESS_SECRET` | random secret 1 |
| `SESSION_SECRET` | random secret 2 (different from 1) |
| `RECEIPT_SIGNED_URL_SECRET` | random secret 3 |
| `MFA_ENCRYPTION_KEY` | 64 hex characters (random secret 4) |
| `COOKIE_SAMESITE` | `none` (web app and API are on different sites; the server then forces secure cookies) |
| `STORAGE_DRIVER` | `s3` |
| `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PUBLIC_BASE_URL` | from your bucket (`S3_ENDPOINT` too for R2/B2) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | from your email provider |

The server **refuses to start** in production if a secret is a placeholder or under 16 characters, and it prints warnings if a secret is under 32 characters, two secrets are identical, local storage is used, or `CLIENT_URL` is not HTTPS. Read the start-up log after every deploy.

**Install the optional packages** you use. They are loaded only when needed:

```bash
npm install            # installs optionalDependencies too (nodemailer, @aws-sdk/client-s3)
```

**Email warning:** in production, if SMTP is not configured, emails are silently not sent. People then cannot reset a forgotten password. Do **not** set `REQUIRE_VERIFIED_EMAIL=true` until email delivery works.

**Frontend** (build-time, in `frontend/.env.production`):

```
VITE_API_URL=https://YOUR-API-HOST/api
```

If your API address changes, also update `connect-src` in `frontend/firebase.json`, otherwise the browser will block the calls.

---

## 3. First deploy

1. **Deploy the API** with start command `npm start` from the `backend` folder (build command `npm install`).
2. **Point your host's health check at `/api/health`.** This is the *liveness* check: it stays 200 while the process is up, so a short database outage does not cause restarts.
3. **Point uptime monitoring at `/api/ready`.** This is the *readiness* check: it returns 503 when the database does not answer.
4. **Create the database indexes** (see section 4).
5. **Create the first admin** (see section 5).
6. **Deploy the frontend:** `cd frontend && npm run build && firebase deploy`.
7. Open the site, sign in as the admin, and set up two-factor authentication when asked.

---

## 4. Database indexes

Searches, bids and the "one booking per time slot" protection depend on indexes. Check them against the real database before a release:

```bash
cd backend
node scripts/syncIndexes.js            # report only: changes nothing
node scripts/syncIndexes.js --apply    # create the missing indexes
```

`--apply` only **creates** indexes. Dropping indexes that are not in the code needs the extra flag `--drop-extra`, so read the report first. If a unique index cannot be built because existing data breaks the rule, the script prints the error and carries on with the other collections.

If you migrated old data, also run once: `node scripts/backfillSlotKeys.js`.

---

## 5. First administrator

The development seed refuses to run in production, so use this instead:

```bash
cd backend
node scripts/createAdmin.js --email you@example.com --name "Your Name"
```

- The script prints a random temporary password **once**. Or set `ADMIN_PASSWORD` in the environment to choose your own (14+ characters, upper case, lower case, a number). The password is never accepted as a command-line argument.
- If the email already has an account, nothing changes. Add `--promote` to make that existing user an admin. Their password is not touched.
- Administrators must use two-factor authentication when `ADMIN_REQUIRE_MFA` is on (the default in production).

---

## 6. Launch checklist

Tick every line before you tell anyone the site is live.

**Secrets and access**
- [ ] Four different random secrets set; none are the placeholder values.
- [ ] No `.env` file is committed. `git log -p -- .env` shows nothing.
- [ ] The MongoDB user can only reach the app's database. Network access is limited to your host where possible.
- [ ] If you can, give the app's database user **no update or delete rights** on the `auditlogs` collection (the app already refuses to edit it; this adds a second lock).

**Photos and email**
- [ ] `STORAGE_DRIVER=s3` and a test upload survives a redeploy.
- [ ] A test password-reset email arrives.

**Behaviour**
- [ ] Start-up log shows **no** `[env] WARNING` lines.
- [ ] `https://YOUR-API/api/ready` returns `{"ok":true,"db":"connected"}`.
- [ ] Sign in works from the live site (cookies are accepted across the two domains).
- [ ] Admin account has two-factor set up. A second admin exists so you cannot lock yourself out.
- [ ] A test listing goes through: create, submit, approve, appears on the site.
- [ ] `npm run audit:prod` in `backend` shows no high or critical problems.

**Backups**
- [ ] Automatic database backups are switched on, and you have restored one to a test database at least once.

---

## 7. Running it day to day

- **Find a problem a user reports.** Every response has an `X-Request-Id` header, and error responses include a `requestId`. Ask the user for it (or find it in the browser's network tab) and search your logs for that value. Logs are one JSON line per request: method, path, status, time in ms. They never contain request bodies, cookies or IP addresses.
- **Closing accounts.** Users can export their data and close their own account from the API (`GET /api/account/export`, `POST /api/account/delete`). Closing erases personal details and photos. Audit-log lines (which include IP addresses) are kept on purpose as a security record.
- **Moderation.** The admin listing queue can be sorted by risk (`?sort=risk`) and filtered (`?risk=high`). The score is advice only; a person decides.
- **Verified sellers.** Sellers send a legal name, ID or passport number (and a business registration number for dealers) at `POST /api/sellers/me/verification`. Admins work the queue at `GET /api/admin/verifications?status=pending`, open a case, and approve, reject or revoke with `PATCH /api/admin/verifications/:id`. **"Verified" only means an admin checked those details against something real (registry, phone call, in person); the system does not check them itself.** ID numbers are stored encrypted with a key derived from `MFA_ENCRYPTION_KEY`, so rotating that key also makes stored IDs unreadable. Opening a case is written to the audit log. ID photos are not accepted yet (needs a private bucket).
- **Search engines (SEO).** `GET /api/seo/sitemap.xml` lists published listings (cached 10 minutes), `GET /api/seo/robots.txt` gives crawler rules, and `GET /api/seo/vehicles/:id` returns the title, description, canonical link and structured data for one listing. A sitemap normally has to be served from the same site as its pages, so put copies at the root of the web app (or have your hosting rewrite to the API) and check in Google Search Console that it is accepted. Crawlers that do not run JavaScript will not see the React page content; real server-side rendering is a separate piece of work.
- **Photo storage limit.** Each user may store `MAX_USER_STORAGE_MB` (default 500) of photos; admins are exempt and 0 means no limit. Going over returns HTTP 413 with code `STORAGE_QUOTA_EXCEEDED`. Seller stats show usage.
- **Listing expiry.** Published listings expire after `LISTING_LIFETIME_DAYS` (default 60) unless the seller renews them with `POST /api/vehicles/:id/renew`. A reminder goes out `LISTING_REMINDER_DAYS` (default 7) before. After `LISTING_MAX_RENEWALS` (default 6) renewals the seller must edit the listing, which sends it back for review. An hourly job does the expiring; listings published before this feature get an expiry date on its first run, so some old listings may expire straight away on first deploy. Switch off with `LISTING_EXPIRY_ENABLED=false`.
- **Promoted listings.** A seller can promote a live listing (`POST /api/vehicles/:id/promote`, stop with `DELETE`) for `PROMOTION_DAYS` (default 7), at most `PROMOTION_MAX_ACTIVE` (default 2) at once. Promoted cars (up to 3 are shown) lead page 1 of the default search with a "Promoted" label; price and mileage sorts and text searches are not affected. Promotions end by themselves, and editing a live listing's details ends its promotion. An administrator can stop one (`DELETE` on the same URL; audited, the seller is told). It is free until you set `PROMOTION_PRICE_KES` above 0.
- **Paid promotions (M-Pesa).** Set `PROMOTION_PRICE_KES` (whole shillings), `PAYMENT_PROVIDER=mpesa`, `PAYMENT_CALLBACK_BASE_URL` (the public https address of the API, no trailing slash), `PAYMENT_WEBHOOK_SECRET` (a long random value) and the four `MPESA_*` values from the Safaricom Daraja portal. A seller pays on the promote page (`/seller/listings/:id/promote`); an M-Pesa prompt appears on their phone and the promotion starts when the payment is confirmed. Safaricom does not sign its results, so the API puts a secret in the result URL (`/api/payments/webhook/mpesa/:paymentId/:token`), compares the amount, and asks Safaricom to confirm before starting anything. A payment whose result never arrives is settled by the status page or by the 15-minute job. If money is taken but the promotion cannot start (the car was sold meanwhile), the payment appears under **Admin, Payments** for a refund: refund in the M-Pesa portal, then mark it refunded. The API never moves money itself. To try it safely: first `PAYMENT_PROVIDER=mock` on your own computer, then the Daraja sandbox (it needs a public https address for `PAYMENT_CALLBACK_BASE_URL`, such as a tunnel), then live. With `mock` no money moves and a phone number ending 0000 fails (development only). Administrators are not charged.
- **Messaging.** Signed-in buyers and sellers can talk inside an enquiry (`/api/messages/threads`). Only the two people in it can read it; anyone else gets a 404. Enquiries from guests (no account) cannot be answered in the app. Wording common in advance-payment scams is flagged and the receiver sees a warning; nothing is blocked automatically. Messages are deleted by the database after 2 years, and when a user closes their account their messages are replaced with a removal notice. Users can block someone (`/api/messages/blocks`), which stops messages and new enquiries both ways without telling the blocked person. A message is reported with `POST /api/reports` (`targetType: "message"`); only the other person in the conversation can report it, and the text is copied into the report as evidence so it survives deletion. Reports appear in the existing admin reports queue.
- **Seller reviews.** A buyer can rate a seller 1 to 5 stars (`POST /api/reviews/seller/:sellerId`) only after a completed viewing with them or a conversation in which the seller wrote back, once per seller. The seller can post one public reply. Reviewers show as "Jane W.". An admin can hide or restore a review with a written reason (`PATCH /api/admin/reviews/:id`). Public seller profiles now include the average rating and count. Ratings are shown as they are; there is no weighting or fraud scoring yet.
- **Price history and market check.** Price changes on a listing are recorded (`GET /api/vehicles/:id/price-history`). `GET /api/vehicles/:id/market` compares the price with other published listings of the same make and model, within 2 model years and the same currency, and says below, fair (within 5%) or above the median. With fewer than 3 comparable listings it says there is not enough data. It is a guide, not a valuation. Prices are recorded from the first edit after deploy; older listings have no history until then.
- **View counting.** A listing view counts once per visitor per day, and not for the seller or for search-engine and link-preview bots. Only a keyed hash is stored for 24 hours. This is based on IP address and browser string, so people sharing one office network and browser may count as one. Existing view totals are not changed.
- **Reserved and sold.** A seller marks a listing reserved, back on sale, or sold with `POST /api/vehicles/:id/sale` (`action`: `reserve`, `unreserve` or `sold`). Reserved and sold listings leave search and take no new enquiries, but can still be opened by link and show their status. Reserved listings do not expire. When a car is sold, people who saved it or asked about it are told. A sold listing cannot be put back on sale by the seller.
- **Admin analytics.** `GET /api/admin/analytics?days=30` (7 to 90) returns daily signups, new listings, publications and enquiries, listings by status, top makes, how fast sellers answer enquiries, and how long listings wait for moderation. All days are UTC. It reads the live database with bounded queries; on a very large database, run it sparingly.
- **Notification settings.** Users can switch off non-essential notifications (`PUT /api/notifications/preferences`). Security alerts, verification results and listing moderation decisions can never be switched off.
- **Dealer CSV import.** Dealer accounts send a CSV as text to `POST /api/vehicles/import` (`{ "csv": "...", "dryRun": true }` to only check it). Required columns: make, model, year, price, mileage; optional: currency, trim, condition, body_type, fuel, transmission, county, city, description, features, negotiable, mileage_unit. At most 100 rows and 100 KB per file, 10 imports per hour. Every row becomes a **draft** (photos are added and each listing is submitted for review as usual). Good rows are saved even if others fail; the response lists the problems by line number.
- **Dealer addresses.** Sellers choose a public address with `PUT /api/sellers/me/slug` (for example `kamau-motors`); the public profile is then available at `GET /api/sellers/by-slug/:slug` and is added to the sitemap as `/dealers/<slug>` (the web app needs a page at that path). Reserved words such as admin, support and rotavo are refused.
- **Shared rate limits (optional).** To run more than one API server, set `REDIS_URL` and install the optional packages (`npm install ioredis rate-limit-redis`). Limits are then counted in Redis for all servers. If `REDIS_URL` is set but the packages are missing, the server stops at start-up. If Redis goes down while running, limits fail open (requests are allowed and an error is logged). This has been tested only with stand-in objects, not with a real Redis server, so test it on a staging copy first. The background jobs still need checking before you run several servers (see known limits).
- **Rotating a secret.** Changing `SESSION_SECRET` or `JWT_ACCESS_SECRET` will invalidate sign-in and security cookies, so expect every user to have to sign in again. Changing `MFA_ENCRYPTION_KEY` makes existing two-factor secrets unreadable, so those users would need to set two-factor up again. Plan these changes for a quiet time and test on a copy first.

---

## 8. Known limits (read these)

1. **Run exactly one API instance unless you have set up Redis for rate limits** (see above). Even then, the background jobs (viewing, auction and listing-expiry sweeps) run inside every server. Their changes are written as conditional updates, which is meant to make running twice harmless, but this has not been tested with several servers. Moving the jobs to a single worker is the safe way to scale out.
2. **Free hosting sleeps.** On many free plans the server is stopped after a quiet period, and the first request afterwards can take 30+ seconds. Use a paid plan that stays running for a real launch.
3. **Paid viewings are switched off in code** (`PAID_VIEWINGS_ENABLED=false`). Do not turn this on until refunds and reconciliation exist for viewings too. Paid *promotions* do have a provider, a protected result URL (mounted before the CSRF check in `app.js`) and a reconciliation job, but refunds are still done by a person in the M-Pesa portal. The M-Pesa code has been tested against stand-in responses only, never against Safaricom itself, so run it in the Daraja sandbox (`MPESA_ENV=sandbox`) with a test number before charging real money.
4. **Prices are not converted between currencies** in search alerts, compare highlights and similar listings. They only compare listings in the same currency.
5. **Account closing is blocked** while a user has a live or unsettled auction or a booked viewing. This is on purpose, so other people are not left hanging.

---

<!--
=============================================================
END OF FILE: docs/DEPLOYMENT.md
=============================================================
-->
