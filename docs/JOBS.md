<!--
=============================================================
FILE: docs/JOBS.md
PURPOSE: Every background job that runs inside the API process: when it
         runs, what it does, how to switch it off, and what keeps two
         servers from doing the work twice.
PROJECT: Rotavo Motors
=============================================================
-->

# Background jobs

All jobs run inside the API process (`backend/src/app.js` starts them). Times
are server cron times unless the row says Nairobi time. Every job catches its
own errors, so one failing job never stops another or the API.

The test `backend/tests/jobsDoc.test.js` fails when a job file exists but is
missing here, when a job is not started in `app.js`, or when a fixed schedule
written here differs from the one in the code.

| Job file | Schedule | What it does | Switch off | Two servers |
| --- | --- | --- | --- | --- |
| `viewingSweepCron.js` | every `VIEWING_SWEEP_INTERVAL_MINUTES` (default 15) minutes | Receipt review status, "viewing tomorrow" reminders, "rate your seller" nudges, saved-car reserved or sold notices | `VIEWING_SWEEP_ENABLED=false` | Database lock |
| `auctionSweepCron.js` | `* * * * *` | Closes finished auctions and picks the winner, cancels unapproved auctions past their end, sends "ends within the hour" notices to bidders and "first bid / reserve met" notices to sellers | Cannot be switched off | Each auction is closed or notified once by an atomic update |
| `listingExpiryCron.js` | `17 * * * *` | Expires listings whose lifetime passed, sends "expires soon" reminders | `LISTING_EXPIRY_ENABLED=false` | Database lock |
| `offerExpiryCron.js` | `*/15 * * * *` | Closes unanswered offers after 72 hours, sends offer reminders and seller nudges | `OFFER_EXPIRY_ENABLED=false` | Database lock |
| `promotionExpiryCron.js` | `*/15 * * * *` | Clears finished promotions, warns a day before they end, refreshes "Best match" scores, settles promotion payments whose result never arrived | `LISTING_EXPIRY_ENABLED=false` (shared with listing expiry) | Database lock |
| `sellerDigestCron.js` | `0 8 * * 1` (Monday 08:00 Nairobi) | Weekly seller email with the "needs your attention" list | `SELLER_DIGEST_ENABLED=false` | Database lock and one row per seller per week |
| `buyerDigestCron.js` | `0 9 * * 6` (Saturday 09:00 Nairobi) | Weekly buyer email about saved cars: price drops and sold cars | `BUYER_DIGEST_ENABLED=false` | Database lock and one row per buyer per week |
| `adminDigestCron.js` | `30 7 * * *` (daily 07:30 Nairobi) | Emails the administrator security warnings to `ALERT_EMAIL`, only on days with a warning. Administrator names are never in it. Does nothing without `ALERT_EMAIL` | `ADMIN_DIGEST_ENABLED=false` | Database lock |

## Notes

- A database lock means one server wins the lock and runs the sweep; the others skip it.
- Notices that must be sent once (reminders, "first bid", "ending soon") are claimed with an atomic update first, so even without a lock two servers cannot both send.
- The admin security page (`/admin/security`) warns when jobs seem to have stopped. See [`WARNINGS.md`](WARNINGS.md).
- The daily security email (`adminDigestCron.js`) is not watched by `jobs_silent`: it sends nothing on quiet days, so silence is normal. If you expect a warning email and none comes, check that `ALERT_EMAIL` is set and look for "Admin security digest" in the server log.
- To see whether a job ran, look for its log line (for example "Auction sweep scheduled") at start-up and the "failed" error lines during the day.

## How to tell a job has stopped

| Job | Warning on the admin security page | It appears when |
| --- | --- | --- |
| `auctionSweepCron.js` | `auctions_overdue` | A live auction is still open 10 minutes after its end time |
| `offerExpiryCron.js` | `offers_overdue` | An open offer is still open 45 minutes after its expiry |
| `listingExpiryCron.js` | `listings_overdue` | A published listing is still online 3 hours after its expiry |
| `promotionExpiryCron.js` | `promotions_overdue` | A promotion that ended over 45 minutes ago is still not cleared |

The viewing sweep and the two weekly email jobs are watched differently. Each
time one runs it touches its row in the job-lock collection, and the warning
`jobs_silent` names a job that has run before but has gone quiet (45 minutes for
the viewing sweep, 8 days for the weekly emails). A job that never ran, or is
switched off, is never named.
