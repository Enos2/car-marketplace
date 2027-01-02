<!--
=============================================================
FILE: docs/COMMANDS.md
PROJECT: Rotavo Motors
=============================================================
Purpose:
  One page that lists every command you can run for Rotavo Motors, in
  the order you will need them, with what each one does, whether it can
  change data, and what a good result looks like.
=============================================================
-->

# Rotavo Motors: commands

Run backend commands in the `backend` folder and frontend commands in the
`frontend` folder. Settings are read from the **project-root `.env`**
(there is no `backend\.env`). On Render, settings live in the dashboard under
**Environment**. No command here prints a secret value.

"Changes data" means it can write to a database. Everything marked **No** only
reads.

## First day (your own computer)

| Command | What it does | Changes data? |
| --- | --- | --- |
| `npm install` | Installs what the folder needs (run in `backend` and in `frontend`) | No |
| `npm run setup:env` (backend) | Creates the project-root `.env` with fresh random secrets, and `frontend/.env.local`. Never overwrites a file | Files only |
| `npm run dev:db` (backend) | Starts a throwaway local MongoDB for development. Leave it running in its own window | Local test data |
| `npm run seed:demo` (backend) | Fills the local database with a demo dealer, a private seller, cars and a buyer. Refuses to run in production | Local test data |
| `npm run dev` (backend, then frontend) | Starts the API, then the website, for development | Local test data |

## Before you deploy

| Command | What it does | Changes data? |
| --- | --- | --- |
| `node scripts/checkAll.mjs` (project root) | Runs every automatic check in one go: backend tests, secret scan, frontend lint, tests, English/Kiswahili texts and the production build. Prints one line per check and a clear pass or fail; never stops at the first failure. Add `--quick` to skip the build | No |
| `npm test` (backend) | Runs all backend tests. All must pass | No |
| `npm run check:env` (backend) | Says in plain words whether your settings are ready for a live server. Add `-- --file path\to\file.env` to check another file, `-- --production` to judge as live | No |
| `npm run check:secrets` (backend) | Looks through the project's git-tracked files for passwords, keys, tokens and `.env` files that should not be on GitHub. Prints file and line only, never the value. Does not read old commits | No |
| `npm run test:email -- you@example.com` (backend) | Sends one test email and explains any mail-server problem | Sends one email |
| `npm test`, `npm run lint`, `npm run check:i18n`, `npm run build` (frontend) | Helper tests, code style, English/Kiswahili completeness, and a full build. All must pass | No |
| `npm run make:icons` (frontend) | Draws the phone-home-screen icons into `public`. Run once, then commit them | Files only |
| `npm run audit:prod` (backend) | Lists known security problems in the packages the live server uses | No |
| `node scripts/syncIndexes.js` (backend) | Reports missing or extra database indexes. Add `--apply` to create the missing ones | Only with `--apply` |
| `node scripts/createAdmin.js --email you@example.com --name "Your Name"` (backend) | Creates the first administrator for a real server. Set `ADMIN_PASSWORD` first, or a random one is printed once | **Yes** |

## After every deploy

| Command | What it does | Changes data? |
| --- | --- | --- |
| `npm run check:live` (backend) | Visits your deployed site and API and checks health, database, CORS, CSRF, sign-in rules, error pages, the site's security headers, the phone manifest, and that the public car, auction and seller pages contain no private fields (it looks at field names only and never prints a value). Needs no password. Add `-- --api <url> --site <url>` for another address | No (one test write that must be refused) |
| `npm run smoke` (backend) | A full test of a running API with the demo accounts: sign-in, roles, promotions. Use it on a local or test server only | Test data |

## Backups (do these on a schedule)

| Command | What it does | Changes data? |
| --- | --- | --- |
| `npm run backup` (backend) | Saves the whole database to `backups/rotavo-<date>.ndjson.gz`. Photos are not included. The file holds private data: keep it safe, never email it | No |
| `npm run backup:verify` (backend) | Checks the newest backup (or `-- <file>`): readable, complete, how old, record counts. Needs no database | No |
| `npm run restore:rehearse` (backend) | Practises a restore into a separate scratch database, compares counts, deletes the scratch copy. Add `-- --keep` to keep it | Scratch database only |
| `npm run restore -- <file>` (backend) | The real restore. Skips collections that already hold data unless you add `--replace`. In production it also needs `--yes-production`. Practise on a test database first | **Yes** |

## Occasional or one-off

| Command | What it does | Changes data? |
| --- | --- | --- |
| `npm run audit:summary` (backend) | Shows how big the audit log is, how many entries it gets per day, which kinds fill it, and how many come from strangers (unknown addresses). Counts only: no addresses, browsers, emails or details. Add `-- --days 30` for a longer window (1 to 365). Use it to decide how long to keep the log | No |
| `node scripts/backfillSlotKeys.js` (backend) | One-time repair that adds double-booking protection to older viewings. Safe to repeat | Yes |
| `node scripts/markAuctionNoticesSent.js` (backend) | Run once before the first deploy that sends seller "first bid" and "reserve met" notices. Without `--apply` it only counts the live auctions that already have bids. With `--apply` it marks those notices as already sent, so sellers do not get a burst of old news. Safe to repeat | Only with `--apply` |
| `node scripts/clearImages.js` (backend) | Development only: removes the photo references from every car. Refuses to run on production or a remote database | **Yes** (dev) |
| `npm run preview` (frontend) | Serves the built website locally to look at it before deploying | No |

## A good order for a release

1. `node scripts/checkAll.mjs` from the project root (or, one by one: `npm test` and `npm run check:secrets` in backend, then `npm test`, `npm run lint`, `npm run check:i18n`, `npm run build` in frontend).
2. `npm run check:env -- --production` with the settings you will use.
3. `npm run backup`, then `npm run backup:verify`.
4. Deploy (Render for the API, Firebase for the website).
5. `npm run check:live`. Open the site on your phone and in Kiswahili.
6. Now and then: `npm run restore:rehearse`.
7. If anything looks wrong or a secret may have leaked: follow [`INCIDENT_RESPONSE.md`](INCIDENT_RESPONSE.md).

<!--
=============================================================
END OF FILE: docs/COMMANDS.md
PROJECT: Rotavo Motors
=============================================================
-->