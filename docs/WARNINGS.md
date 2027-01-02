<!--
=============================================================
FILE: docs/WARNINGS.md
PURPOSE: Every warning an administrator sees on the security page and
         every "needs your attention" item a seller sees on the dashboard
         (and in the Monday email), with when it appears and what to do.
PROJECT: Rotavo Motors
=============================================================
-->

# Warnings and attention items

Both lists show **numbers only**. They never show names of buyers, reporters
or sellers, phone numbers, emails, amounts or message text. The only
exceptions are `admins_without_mfa`, which names the administrators who need to
switch on two-factor, and `jobs_silent`, which names background jobs.

The test `backend/tests/warningsDoc.test.js` fails when a code exists in the
code but is missing here, or is listed here but no longer exists.

## Administrator security page (`/admin/security`)

| Code | Level | When it appears | What to do |
| --- | --- | --- | --- |
| `admins_without_mfa` | warn | An active administrator has no two-factor | Ask them to switch it on today |
| `credential_stuffing` | warn | One address failed 20+ sign-ins in a day, or 100+ failures in total | Check the addresses listed; consider blocking them |
| `token_reuse` | warn | An old session token was used again (7 days) | Treat the account as possibly stolen; ask the owner to change the password |
| `email_change_failures` | warn | 5+ refused email changes in a day | Check for a stolen session |
| `email_changes` | info | 10+ email addresses changed in a day | Usually harmless; look if it keeps growing |
| `reports_waiting` | info, warn at 5+ | Reports open over 48 hours | Decide the oldest reports |
| `listings_waiting` | info, warn at 10+ | Listings waiting for approval over 24 hours | Review the pending listings |
| `receipts_waiting` | info, warn at 10+ | Viewing payment receipts waiting for review over 24 hours | Review the receipts |
| `verifications_waiting` | info, warn at 5+ | Seller verification requests waiting over 48 hours | Decide the oldest requests |
| `auctions_waiting` | info, warn at 5+ | Auctions waiting for approval over 24 hours | Review the pending auctions |
| `payments_review` | info, warn at 3+ | Payments held for manual review over 24 hours | Decide the payment; customers have paid and are waiting |
| `auctions_unsettled` | info, warn at 5+ | Auctions ended with a winner over 7 days ago and not settled | Check the sale was completed, then settle the auction |
| `auctions_overdue` | warn | A live auction passed its end time by over 10 minutes and was not closed | The auction job may have stopped; check the server logs (see JOBS.md) |
| `offers_overdue` | warn | An open offer (pending or countered) is over 45 minutes past its expiry and was not closed | The offer expiry job may have stopped; check the server logs (see JOBS.md) |
| `listings_overdue` | warn | A published listing is over 3 hours past its expiry and still online | The listing expiry job may have stopped; check the server logs (see JOBS.md) |
| `promotions_overdue` | info | A promotion ended over 45 minutes ago and was not cleared | The promotion job may have stopped; check the server logs (see JOBS.md) |
| `jobs_silent` | info | The viewing sweep or a weekly email job has run before but not for much longer than its schedule (45 minutes, or 8 days for the weekly emails) | Names the jobs. The server may have been asleep; if it keeps showing, check the server logs (see JOBS.md) |
| `email_failing` | warn | At least 5 of this server's last 20 real email attempts failed (and at least half), or the last 5 all failed. Counted in server memory since the last start | Check the mail settings (SMTP_* in the Render Environment tab) and run `npm run test:email` |
| `signups_burst` | warn | 30+ new accounts created in the last hour | Check the newest accounts; automatic sign-ups may be running. Consider tightening the sign-up rate limit |
| `listings_burst` | warn | 20+ new listings created in the last hour | Check the newest listings for spam and who posted them |
| `signup_probing` | warn | 30+ sign-ups refused in the last hour because the address already has an account | Someone may be checking which addresses are registered; check the sign-in addresses and the sign-up rate limit |
| `reset_flood` | warn | 30+ password-reset requests in the last hour | Someone may be testing many addresses or flooding inboxes; check the sign-in addresses and the rate limits |
| `mfa_disabled` | warn | Two-factor switched off 5+ times in a day | Possible account takeovers; check the audit log (`auth.mfa.disabled`) |
| `password_change_failures` | warn | 5+ refused password changes in a day (wrong current password) | A stolen session may be trying to lock an owner out; check the audit log (`auth.password.change.failed`) |
| `resets_completed` | warn | 15+ password resets finished in a day | Email accounts may be used to take over accounts; check the audit log (`auth.password.reset`) |
| `records_viewed` | warn | Administrators opened 20+ private records in a day (seller verification records and account activity histories together) | An administrator account may be misused; check the audit log (`verification.viewed` and `user.activity.viewed`) to see which administrator |
| `admin_exports` | warn | 5+ audit-log or revenue downloads in a day | Data may be taken out through an administrator account; check the audit log (`audit.exported`, `admin.revenue.export`) |
| `suspensions_burst` | warn | 10+ accounts suspended in a day | An administrator account may be misused, or a mistake is being repeated; check the audit log (`user.suspend`) to see which administrator |
| `removals_burst` | warn | 20+ listings removed by administrators in a day | Same as above; check the audit log (`vehicle.remove`) |
| `mfa_locked` | warn | 3+ accounts locked out of two-factor codes in a day | Someone knows those passwords; check the audit log (`auth.mfa.locked`) and tell the owners to change them |
| `refunds_waiting` | warn | A paid promotion could not start and is not refunded after 24 hours | Refund it; money is owed to a seller |
| `scam_messages` | warn | 10+ chat messages flagged as advance-payment scams in a day | Check the reports and the newest listings |
| `many_locked` | info | 5+ accounts locked right now | Look for a guessing attack. On the Users page, the "Locked out" filter lists them |

## Seller dashboard and Monday email

| Code | Level | When it appears | Where it links |
| --- | --- | --- | --- |
| `refund_due` | high | A promotion payment is being refunded because it could not start | Payments |
| `offers_waiting` | high | Offers wait for an answer | Offers |
| `offers_expiring` | high | Pending offers run out within 24 hours | Offers |
| `followups_due` | high | Follow-ups are due | Enquiries |
| `new_enquiries` | medium | New enquiries are unanswered | Enquiries |
| `unread_messages` | medium | Buyer messages unread for over a day | Enquiries |
| `record_viewings` | medium | Viewings passed without a recorded outcome | Viewings |
| `stale_reserved` | medium | Cars reserved for over 14 days | Reserved listings |
| `expiring` | medium | Listings expire within 7 days | Published listings |
| `rejected` | medium | Listings were rejected | Rejected listings |
| `auctions_pending` | medium | Auctions waiting for approval for over a day | Auctions |
| `unreplied_reviews` | low | Reviews wait for a reply | Reviews |
| `quiet_listings` | low | Listings online over a week with 2 views or fewer | Published listings |
| `few_photos` | low | Published listings with fewer than 5 photos | Published listings |
| `auctions_no_bids` | low | Live auctions with no bids for over a day | Auctions |
| `drafts` | low | Drafts not submitted | Draft listings |
| `promo_ending` | low | A promotion ends within 3 days | Published listings |
