<!--
=============================================================
FILE: docs/INCIDENT_RESPONSE.md
PROJECT: Rotavo Motors
=============================================================
Purpose:
  What to do, in order, when something goes wrong: the site is down, a
  secret may have leaked, an account was taken over, or personal data may
  have been exposed. Written to be followed calmly at 2 a.m. by one person.
  This is a practical checklist, not legal advice: have a Kenyan data
  protection lawyer review the "personal data" section before launch.
=============================================================
-->

# Rotavo Motors: when something goes wrong

Stay calm and work in this order: **stop the damage, keep evidence, fix, tell
the right people, learn**. Write down what you do and the time (a notes file is
fine). Never paste secrets, passwords or customer data into chat, email or
tickets.

## 0. Quick map

| What happened | Go to |
|---|---|
| Site or API not answering | 1 |
| A password, key or token may have leaked (for example it was pushed to GitHub) | 2 |
| A user says their account was taken over, or you see strange sign-ins | 3 |
| Customer data may have been seen or taken by someone who should not have it | 4 |
| A new version broke something | 5 |
| Someone is flooding the site, or fake listings are appearing | 6 |

## 1. Site or API is down

1. Open `https://car-marketplace-api-sw94.onrender.com/api/health`. It should answer `{"ok":true}`.
   - No answer for up to a minute on the free plan can just be the server waking up. Wait, then try again.
2. Open `/api/ready`. If health works but ready says 503, the **database** is the problem: check MongoDB Atlas (cluster paused, network access list, or credentials changed).
3. Render dashboard: **Logs** (look for `[env] Missing required variables` or a crash), then **Events** (a failed deploy). Restore the last good deploy with **Rollback** if a deploy caused it.
4. From your computer: `npm run check:live` in `backend` tells you which part is failing.
5. If the website (not the API) is down, check Firebase Hosting status and redeploy the last good build.

## 2. A secret may have leaked

Treat it as leaked if it was ever in a pushed commit, a screenshot, a chat, an email or a shared screen, **even if you deleted it quickly**. Deleting from GitHub does not un-leak it.

1. **Change it at its source first** (this is the step that actually protects you):
   | Secret | Where to change it |
   |---|---|
   | MongoDB password | Atlas: Database Access, edit the user, new password. Update `MONGODB_URI` on Render |
   | `JWT_ACCESS_SECRET`, `SESSION_SECRET` | Make new long random values (`npm run setup:env` shows how to generate them). Update on Render. **This signs everyone out**, which is what you want |
   | `MFA_ENCRYPTION_KEY` | Do not just change it: administrators' two-factor secrets are encrypted with it. Ask for help re-enrolling them first |
   | SMTP password | Your mail provider's dashboard, new app password. Update `SMTP_PASS` |
   | Photo bucket keys | Cloud provider console: create a new key, switch Render to it, delete the old key |
   | M-Pesa (Daraja) keys | Safaricom developer portal: regenerate. Update on Render |
2. Put the new values in the Render dashboard (Environment tab) and redeploy. Never in a file that goes to GitHub.
3. Run `npm run check:env -- --production` to confirm nothing is missing, then `npm run check:live`.
4. Run `npm run check:secrets` to find any other copy still in the project.
5. Check the audit log (Admin, Audit logs) and Atlas access logs for use of the old secret during the exposure window. If you find any, go to section 4.
6. Remove the value from the repository. Removing it from old commits needs a history rewrite and a force push; do that only with care and a backup, and remember copies and forks may already exist, so step 1 matters more than this step.

## 3. A user account was taken over

1. Admin, Users: **suspend** the account so nobody can use it while you work.
2. Ask the owner (by a channel you trust, not a reply to a suspicious message) to reset the password at `/forgot-password`. A reset signs out all other devices.
3. Look in the audit log (Admin, Audit logs) for that user's sign-ins and what the account did: listings changed, offers made, payment details. Ask the owner to check Account, Security on their side for devices they do not recognise and sign them out.
4. If it was a seller: review their live listings and messages for scam text; hold anything suspicious (Admin, Listings).
5. If it was an **administrator**: also change every other administrator's password, revoke all their sessions, confirm two-factor is on, and review every admin action in the audit log since the last time you are sure it was the real person.
6. If many accounts are affected, assume a bigger problem and go to section 2 and section 4.

## 4. Personal data may have been exposed

Personal data here means names, emails, phone numbers, messages, viewing bookings, payment records, and anything else about a person.

1. **Contain**: close the hole (change the leaked secret, suspend the account, take down the bad deploy). Keep logs and backups as they are; do not delete anything.
2. **Work out what happened** and write it down: what data, how many people, from when to when, how it happened, whether it is still happening.
3. **Telling people**: under the Kenya Data Protection Act, 2019, a data controller must tell the **Office of the Data Protection Commissioner (ODPC)** about a breach that is likely to put people at risk within **72 hours** of becoming aware, and tell the affected people without delay when the risk is high. Check the current rules and the ODPC's reporting form at <https://www.odpc.go.ke>, and ask your lawyer, because details change and this page is not legal advice.
4. A message to affected people should say plainly: what happened, what data was involved, what you have done, what they should do (for example change their password, watch for scam calls), and how to contact you. Do not blame, do not minimise, do not include any password or personal data in the message.
5. Offer to help: password reset links, a review of their account activity.
6. Afterwards: fix the root cause, add a test or check so it cannot happen again, and keep your notes.

## 5. A new version broke something

1. Render: **Rollback** to the last good deploy (API). Firebase: redeploy the previous build (website).
2. If the problem is bad data written by the new version, do **not** restore a backup straight away. First `npm run backup` (keeps the current state), then decide. Practise with `npm run restore:rehearse`.
3. Run `npm run check:live` to confirm the rollback worked.
4. Write a test that would have caught it, then fix forward.

## 6. Flooding or fake listings

- Heavy traffic: the API already rate-limits per route. If one address or one account is the source, suspend the account (Admin, Users). For a flood from many addresses, put Cloudflare or a similar service in front of the API and turn on "under attack" mode.
- Fake listings: Admin, Reports shows what trusted users have reported; three trusted reports hold a listing automatically. Hold or remove the rest by hand. Suspend the seller if it is deliberate.
- Scam messages: Admin, Users to suspend; users can block and report from Messages.

## 7. After any incident

- What was the first sign, and how long before we noticed? Add a check or an alert so it is faster next time (see `MONITORING.md`).
- Was a secret involved? Rotate it even if you think it was not used.
- Add the lesson to this page.

## Contacts to fill in (keep this list somewhere outside the project)

| Who | Contact |
|---|---|
| You and a backup person who can act | |
| Render, MongoDB Atlas, Firebase, mail provider support | |
| A Kenyan data protection lawyer | |
| ODPC | <https://www.odpc.go.ke> |

<!--
=============================================================
END OF FILE: docs/INCIDENT_RESPONSE.md
PROJECT: Rotavo Motors
=============================================================
-->