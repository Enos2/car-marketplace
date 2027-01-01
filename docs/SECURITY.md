<!--
=============================================================
FILE: docs/SECURITY.md
PROJECT: Rotavo Motors
=============================================================
Purpose:
  The security policy: how to report a problem, what protections exist,
  which automatic checks guard them, and what is NOT covered yet. GitHub
  shows this file as the repository's "Security policy". Keep it honest:
  only list protections that exist in the code, and update it when they
  change. This is a practical description, not a legal document.
=============================================================
-->

# Rotavo Motors: security policy

## Reporting a problem

If you think you found a security problem in Rotavo Motors, please tell us
privately **before** telling anyone else, and do not post details in a public
issue.

- On GitHub, use **Security → Report a vulnerability** on this repository
  (the owner must switch "Private vulnerability reporting" on once in the
  repository settings).
- A contact email address for security reports has not been published yet. The
  owner should add one here, and show it on the site by setting
  `VITE_CONTACT_EMAIL`, before real users arrive.

Please include what you did, what you saw, and the address of the page. Do not
read, change or delete other people's data, do not run automated attacks that
slow the site down, and do not test with real customers' accounts. We will
answer as fast as a small team can, fix the problem, and thank you.

## What is protected, and how

| Area | Protection | Guarded by an automatic check |
| --- | --- | --- |
| Sign-in | bcrypt passwords, strong password rules, lockout after 5 failures, optional authenticator-app two-factor (required for administrators in production), rotating refresh tokens with theft detection. Sign-in and password-reset answers are the same whether or not an account exists, so they cannot be used to guess who has one | backend tests, `backend/tests/loginUniformity.test.js` |
| Account alerts | Owners are emailed and notified in the app when their password is changed or reset, two-factor is turned on or off, backup codes are used or replaced, a sign-in comes from a new device, or wrong guesses lock the account (once per streak, so it cannot flood an inbox). The Security page also lists the last 30 security events of the account, with failed attempts highlighted; it shows only fixed labels, the device and a shortened address | `backend/tests/securityAlerts.test.js`, `lockoutAlert.test.js`, `accountActivity.test.js`, `securityRound15.test.js` |
| Crashed-page reports | When a page crashes in a browser, the site sends the server log only the error name, a short message and the page path (no query string, no hash, long ids replaced). Nothing is stored in the database, nothing about the visitor is sent, at most 3 reports per page load, and the endpoint is rate limited (20 per 10 minutes), cut to fixed lengths, stripped of control characters and passed through the log redaction | `backend/tests/clientErrors.test.js`, `frontend/tests/reportCrash.test.js` |
| Who may call what | Every data-changing API route needs a signed-in user except a short written list; every admin route checks the administrator role | `backend/tests/routeGuards.test.js` |
| What each person can see | Public pages, sellers, buyers and administrators each get a cleaned view: no fraud flags or risk score, no photo fingerprints, no full VIN, no phone numbers on public pages, no administrator notes, no hashed IP addresses, and no private verification record for sellers. A new database field with a secret-looking name fails a test until a person reviews it | `backend/tests/publicVehicle.test.js`, `publicSeller.test.js`, `publicAuction.test.js`, `sellerInquiryPrivacy.test.js`, `viewingView.test.js`, `sellerOwnProfile.test.js`, `offerPrivacy.test.js`, `insightPrivacy.test.js`, `secretFields.test.js` |
| Guessing and spam | Every open route that changes data has a rate limiter, and the password and two-factor routes use the strict ones. A new open route with no limiter fails a test | `backend/tests/rateLimitCoverage.test.js` |
| Injection | Query strings are read flat, so database operators such as `status[$ne]=x` cannot arrive as objects; request bodies lose `$` and `.` keys; the public search filter only builds plain values | `backend/tests/queryInjection.test.js` |
| Error answers | In production an unexpected server error says only "Server error": no internal message, system code, details or stack. Duplicate-record errors never repeat the value | `backend/tests/errorHandler.test.js` |
| Screens | Admin, seller and private buyer pages are wrapped in guards | `frontend/tests/routes.test.js` |
| Browser protections | Content Security Policy (scripts only from the site itself), HSTS, no framing, permissions switched off | `frontend/tests/hosting.test.js` and `npm run check:live` |
| Cross-site requests | Allowed-origin check plus a signed CSRF token on every data-changing request | backend tests |
| Secrets | Never stored in the repository; settings live in the project-root `.env` or the host's dashboard | `npm run check:secrets` (also run in CI) |
| Libraries | Known-vulnerability check of production libraries on every push; automatic update proposals. Every backend package has a real version range (never `*` or `latest`), so a fresh install cannot pull in an unchosen release | CI (`npm audit`), Dependabot and `backend/tests/dependencyPins.test.js` |
| Photos | Type and size limits, decoded and re-encoded, metadata removed | backend tests |
| Email links | One-click "stop these emails" links are signed, expire after 60 days and can only switch alerts off | `backend/tests/unsubscribe.test.js` |
| Moderation | Reports from trusted accounts hold a listing for review; reporters are never shown to sellers | backend tests |
| Admin warnings | The admin security page turns raw counts into plain warnings (guessing attacks, stolen-token signs, administrators without two-factor, waiting reports, listings, receipts, verifications, auctions and payments, unrefunded promotions, scam messages, bursts of new accounts or listings, floods of password-reset requests, and two-factor being switched off or locked out many times), and they say when a background job (auctions, offers, listing expiry, promotions, viewing sweep, weekly emails) seems to have stopped or when emails keep failing to send (the email memory keeps only counts and times, never addresses or text). They show numbers only, never names of people, emails, amounts or message text (the only names shown are administrators without two-factor and background jobs). Every warning is written down with what to do | `docs/WARNINGS.md`, `backend/tests/warningsDoc.test.js` and one test per warning |
| Automatic notices | Security and account notices can never be switched off, so a stolen session cannot silence a sign-in alert or a moderation decision. Notice texts carry no amounts, names, contact details or private message text, and the hidden auction reserve price is never put in one. Every notice type is written down | `docs/NOTIFICATIONS.md`, `backend/tests/notificationsDoc.test.js`, `auctionSellerNotices.test.js` |
| Code habits | The server code never uses `eval`, `new Function`, `Math.random` (tokens come from `crypto`) or shell commands, and it writes to the log only through the logger, except in a few start-up files. Messages never send people to a `backend/.env` file that does not exist | `backend/tests/codeHygiene.test.js` |
| Documents | Every document is listed in `docs/README.md`; no document holds a secret-looking value or a real email address; the names of tests, documents and scripts quoted in this table must exist | `backend/tests/docsIndex.test.js`, `securityDoc.test.js` |
| Background jobs | Every job catches its own errors, runs once even with several servers (database lock or atomic update) and is written down with how to switch it off | `docs/JOBS.md`, `backend/tests/jobsDoc.test.js` |
| Monitoring | Alert email for bursts of server errors; uptime checks on `/api/health` and `/api/ready` | `docs/MONITORING.md` |
| Backups | Backup, verify and a restore rehearsal into a scratch database | `npm run backup:verify`, `npm run restore:rehearse` |

## What we keep, and for how long

- Account details (name, email, optional phone), listings, photos, saved cars
  and searches, notifications, quick replies and team links: until the person
  closes their account. Closing it erases them, and listing photos are removed
  from storage. Closing needs the password, the typed word DELETE and, if
  two-factor is on, a two-factor sign-in. It is blocked while there is a live
  auction, an unsettled bid or an upcoming viewing.
- Messages, enquiries and viewings: the text and contact details the person
  wrote are blanked or replaced ("Deleted user"), but the rows stay so the
  other side's history still makes sense.
- Bids, auctions, reports, soft-deleted listings and the audit log: kept, with
  the person's details anonymised, so history and fraud checks stay consistent.
- Security log of sign-ins and admin actions: kept as an append-only audit log.
- Weekly-email send records: only a user id and a week label, deleted
  automatically after 90 days.
- Short-lived items (one-time email tokens, view counters) delete themselves
  automatically.
- Phone numbers are never shown on public pages. A seller's number is only
  shown to signed-in buyers when the seller chooses to share it.

## Known limits (please read)

- Paid viewings and checkout are switched off in the code until refunds and
  reconciliation are built and tested. Paid promotions (M-Pesa) have signed
  result callbacks, but they have only been tested with the `mock` provider
  and have not yet been tested end to end with real money.
- The alert tests prove the code calls the alert senders, with the email and in-app senders replaced by recorders; they do not prove an email reached an inbox. Use `npm run test:email` for that.
- The admin warning thresholds (for example 5 reports, 10 listings, 24 hours) are
  starting values chosen without real traffic. Adjust them in
  `backend/src/services/securityOverview.js` once the team sees how many
  items normally wait.
- Sign-in and password-reset attempts for addresses with no account are recorded in the audit log without the address (only a flag, the request's address and browser), so guessing against them shows up in the warnings. The audit log grows with them, and no retention period is set yet.
- The "emails are failing" warning is counted in the memory of one server since it last started. It starts empty after a restart, and with several servers each one sees only its own emails.
- The weekly seller email lists only the 6 most urgent items and says how many
  more wait on the dashboard, which lists all of them.
- The rate-limit test checks that a limiter is attached to each route, not how strict the limits are.
- Registering with an email that already has an account says so, which tells a
  stranger that the email is registered. This is a deliberate trade-off for a
  clearer sign-up.
- Rate limits are counted in server memory unless `REDIS_URL` is set. With more
  than one API server, set it.
- The website is rendered in the browser, so search engines see less of it than
  a server-rendered site.
- Kiswahili wording needs a native speaker's review, and the Terms and Privacy
  pages are English only until a lawyer has reviewed a Kiswahili version.
- The privacy tests use made-up records and stand-in database calls, not the live
  database, so they prove the cleaning code works, not that every live record is
  clean. Check a real response by hand now and then.
- Automatic checks find mistakes that were thought of in advance. They do not
  replace a penetration test by an independent expert, which is recommended
  before taking real money.

## If something goes wrong

Follow [`INCIDENT_RESPONSE.md`](INCIDENT_RESPONSE.md).

<!--
=============================================================
END OF FILE: docs/SECURITY.md
PROJECT: Rotavo Motors
=============================================================
-->