<!--
=============================================================
FILE: docs/MONITORING.md
PROJECT: Rotavo Motors
=============================================================
Purpose:
  Set up an OUTSIDE uptime monitor for Rotavo Motors in about ten
  minutes, for free. It does two jobs at once: it emails you when the
  site or the database is down, and its regular visits stop the free
  Render server from falling asleep (which is what makes the first page
  load take up to a minute).
=============================================================
-->

# Rotavo Motors: uptime monitoring

The site already emails you when the server reports a burst of errors
(`ALERT_EMAIL`). That only works while the server itself is running. If the
server is asleep, crashed, or the database is unreachable, nothing is running
to send that email. An **outside** monitor fixes this: a free service that
visits your site every few minutes and tells you when it stops answering.

## What to watch

| What | Address | Why | Expect |
|---|---|---|---|
| Server alive | `https://car-marketplace-api-sw94.onrender.com/api/health` | Cheap check, also keeps the free server awake | HTTP 200 and the text `"ok":true` |
| Database answering | `https://car-marketplace-api-sw94.onrender.com/api/ready` | Fails (503) when MongoDB cannot be reached | HTTP 200 and the text `"ok":true` |
| Website | `https://rotavo-motors.web.app/` | The pages people actually open | HTTP 200 |

Neither API address returns any personal data: `/api/health` answers
`{"ok":true,"db":"connected"}` and nothing else.

## Setup with UptimeRobot (free plan)

These steps use UptimeRobot because its free plan is enough. Other services
(Better Stack, cron-job.org, Freshping) work the same way. Plans and limits
change, so check the current free limits on their pricing page.

1. Create a free account at uptimerobot.com and confirm your email.
2. **Add New Monitor** and choose **HTTP(s)** (or **Keyword**, see below).
3. Add the three monitors from the table. Friendly names: `Rotavo API health`,
   `Rotavo database`, `Rotavo website`.
4. Set the interval to the shortest the free plan allows (5 minutes is typical).
5. For the two API monitors choose **Keyword** and set the keyword to
   `"ok":true` with "Alert when keyword does not exist". This catches the case
   where the server answers 200 with an error page.
6. Under **Alert contacts**, add your email (and, if you like, the phone
   notification in the UptimeRobot app). Attach them to every monitor.
7. Press **Create Monitor** for each. Within a few minutes each shows **Up**.

## Why this also fixes the slow first load

On Render's free plan the server goes to sleep after about 15 minutes with no
visits, and the next visitor waits up to a minute while it starts. A visit
every 5 minutes means it rarely sleeps. Two things to know:

- Render's free plan has a monthly allowance of running hours. One service
  running all month fits in it, but several services share it. If you run more
  than one free service, check your hours in the Render dashboard.
- Hosting rules change. If the server still sleeps, or Render says pings are
  not allowed, the real fix is a paid instance (about the price of a lunch per
  month) rather than more pings.

## When an alert arrives

1. Open `https://rotavo-motors.web.app/` in a browser. If the website is up but
   the API is not, the problem is the server or the database.
2. Open the Render dashboard, then your service, then **Logs**. A deploy that
   failed on a missing or short secret shows a line starting `[env]`; fix the
   value in **Environment** and redeploy.
3. If only `Rotavo database` is down, open MongoDB Atlas. Common causes: the
   cluster is paused (free clusters pause after a long quiet period), your
   network access list no longer allows Render, or the password changed.
4. From the backend folder run `npm run check:live` to see every public check
   at once. Paste the output if you want help reading it.
5. When it is back up, note what happened in your own log. Three alerts in a
   week for the same cause is the signal to move that part to a paid plan.

## Also worth doing

- Turn on UptimeRobot's **SSL expiry** reminder for the website monitor, so a
  certificate problem never surprises you.
- Keep one working backup: `npm run backup`, then `npm run backup:verify`, then
  `npm run restore:rehearse` now and then (see the backup notes in the README).
- A monitor tells you the site is **up**, not that it is **correct**. Run
  `npm run check:live` after every deploy.

<!--
=============================================================
END OF FILE: docs/MONITORING.md
PROJECT: Rotavo Motors
=============================================================
-->