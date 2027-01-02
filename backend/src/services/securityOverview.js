// =============================================================
// FILE: backend/src/services/securityOverview.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules for the admin security overview: turns the raw counts
//   (failed sign-ins, lockouts, refresh-token reuse, admins without
//   two-factor, noisiest addresses) into plain warnings an administrator
//   can act on. No database here, so it is fully tested.
//
//   Warnings (each has a level, a code and a message):
//     admins_without_mfa    warn  an active administrator has no two-factor
//     credential_stuffing   warn  one address failed 20+ times in a day, or
//                                 100+ failures in total in a day
//     token_reuse           warn  a stolen session token may have been replayed
//     email_change_failures warn  5+ refused email-address changes in a day (a
//                                 stolen session trying to take over an account)
//     email_changes         info  10+ email addresses changed in a day (unusual)
//     reports_waiting       info  1+ user reports still open after 48 hours (warn at 5+)
//     listings_waiting      info  1+ listings waiting for approval for over 24 hours (warn at 10+)
//     receipts_waiting      info  1+ viewing payment receipts waiting for review for over 24 hours (warn at 10+)
//     verifications_waiting info  1+ seller verification requests waiting over 48 hours (warn at 5+)
//     auctions_waiting      info  1+ auctions waiting for approval for over 24 hours (warn at 5+)
//     payments_review       info  1+ payments held for manual review for over 24 hours (warn at 3+)
//     auctions_unsettled    info  1+ auctions that ended with a winner over 7 days ago and are not settled (warn at 5+)
//     auctions_overdue      warn  1+ live auctions whose end time passed over 10 minutes ago and were not closed
//                                 (the minute-by-minute auction job may have stopped)
//     offers_overdue        warn  1+ open offers (pending or countered) whose expiry passed over 45 minutes ago and were not closed
//                                 (the offer expiry job may have stopped)
//     listings_overdue      warn  1+ published listings whose expiry passed over 3 hours ago and are still online
//                                 (the listing expiry job may have stopped)
//     promotions_overdue    info  1+ listings whose promotion ended over 45 minutes ago and was not cleared
//                                 (the promotion job may have stopped; search already ignores ended promotions)
//     jobs_silent           info  a background job that has run before has not run for much longer than
//                                 its schedule (viewing sweep, weekly emails). Names the jobs.
//     email_failing         warn  recent email deliveries keep failing (this server's memory since it started)
//     signups_burst         warn  30+ new accounts created in the last hour (automatic sign-ups, or a campaign)
//     listings_burst        warn  20+ new listings created in the last hour (spam, or one account flooding the site)
//     signup_probing        warn  30+ sign-ups refused in the last hour because the address already has an account
//                                 (someone is checking which addresses are registered)
//     reset_flood           warn  30+ password-reset requests in the last hour (someone is mass-testing addresses,
//                                 or flooding inboxes)
//     password_change_failures warn 5+ refused password changes in a day (a stolen session trying to lock the owner out)
//     resets_completed      warn  15+ password resets finished in a day (accounts may be taken over through email)
//     records_viewed        warn  20+ private records (seller verification records and account activity histories) opened by administrators in a day
//                                 (an administrator account may be misused)
//     admin_exports         warn  5+ audit-log or revenue downloads in a day (data may be taken out)
//     suspensions_burst     warn  10+ accounts suspended in a day (an administrator account may be misused, or a mistake)
//     removals_burst        warn  20+ listings removed by administrators in a day (same reasons)
//     mfa_disabled          warn  5+ two-factor switch-offs in a day (accounts being taken over)
//     mfa_locked            warn  3+ accounts locked out of two-factor codes in a day (a stolen password in use)
//     refunds_waiting       warn  1+ paid promotions that could not start and are still not refunded
//                                 after 24 hours (money owed to a seller)
//     scam_messages         warn  10+ chat messages flagged as possible advance-payment
//                                 scams in a day (a scam campaign may be running)
//     many_locked           info  5+ accounts locked right now
// =============================================================

'use strict';

const THRESHOLDS = Object.freeze({
  ipFailuresPerDay: 20,
  totalFailuresPerDay: 100,
  lockedNow: 5,
  emailChangeFailuresPerDay: 5,
  emailChangesPerDay: 10,
  scamMessagesPerDay: 10,
  reportsWaitingWarn: 5,
  listingsWaitingWarn: 10,
  receiptsWaitingWarn: 10,
  verificationsWaitingWarn: 5,
  auctionsUnsettledWarn: 5,
  auctionsWaitingWarn: 5,
  paymentsReviewWarn: 3,
  signupsPerHour: 30,
  listingsPerHour: 20,
  signupsRefusedPerHour: 30,
  resetRequestsPerHour: 30,
  mfaDisabledPerDay: 5,
  mfaLockedPerDay: 3,
  passwordChangeFailuresPerDay: 5,
  resetsCompletedPerDay: 15,
  recordsViewedPerDay: 20,
  adminExportsPerDay: 5,
  suspensionsPerDay: 10,
  removalsPerDay: 20,
});

/**
 * @param {{ failed24h: number, locked24h: number, mfaFailed24h: number, failed7d: number,
 *           emailChangeFailed24h?: number, emailChanged24h?: number, scamMessages24h?: number, reportsWaiting?: number, listingsWaiting?: number, receiptsWaiting?: number, refundsWaiting?: number, verificationsWaiting?: number, auctionsUnsettled?: number, auctionsWaiting?: number, paymentsReview?: number, auctionsOverdue?: number, offersOverdue?: number, listingsOverdue?: number, promotionsOverdue?: number, silentJobs?: string[], emailFailing?: boolean, signups1h?: number, listings1h?: number, resetRequests1h?: number, signupsRefused1h?: number, mfaDisabled24h?: number, mfaLocked24h?: number, passwordChangeFailed24h?: number, resetsCompleted24h?: number, recordsViewed24h?: number, adminExports24h?: number, suspensions24h?: number, removals24h?: number, lockedNow: number, reuseFamilies7d: number,
 *           adminsWithoutMfa: {_id: any, name: string}[], topIps: {ip: string, count: number}[], topResetIps?: {ip: string, count: number}[] }} d
 */
function buildWarnings(d) {
  const out = [];
  if (d.adminsWithoutMfa && d.adminsWithoutMfa.length > 0) {
    out.push({
      level: 'warn',
      code: 'admins_without_mfa',
      message: `${d.adminsWithoutMfa.length} administrator${d.adminsWithoutMfa.length === 1 ? ' has' : 's have'} no two-factor authentication: ${d.adminsWithoutMfa.map((a) => a.name).join(', ')}.`,
    });
  }
  const worstIp = (d.topIps || []).reduce((m, x) => (x.count > m ? x.count : m), 0);
  if (worstIp >= THRESHOLDS.ipFailuresPerDay || d.failed24h >= THRESHOLDS.totalFailuresPerDay) {
    out.push({
      level: 'warn',
      code: 'credential_stuffing',
      message: 'Many failed sign-ins in the last 24 hours. Someone may be guessing passwords. Check the addresses below.',
    });
  }
  if (d.reuseFamilies7d > 0) {
    out.push({
      level: 'warn',
      code: 'token_reuse',
      message: `${d.reuseFamilies7d} session${d.reuseFamilies7d === 1 ? ' was' : 's were'} ended in the last 7 days because an old session token was used again. This can mean a stolen token.`,
    });
  }
  const emailFailed = Number(d.emailChangeFailed24h) || 0;
  if (emailFailed >= THRESHOLDS.emailChangeFailuresPerDay) {
    out.push({
      level: 'warn',
      code: 'email_change_failures',
      message: `${emailFailed} email-address changes were refused in the last 24 hours because the password was wrong. Someone with access to a signed-in session may be trying to take over an account.`,
    });
  }
  const emailChanged = Number(d.emailChanged24h) || 0;
  if (emailChanged >= THRESHOLDS.emailChangesPerDay) {
    out.push({ level: 'info', code: 'email_changes', message: `${emailChanged} email addresses were changed in the last 24 hours. That is more than usual.` });
  }
  const scam = Number(d.scamMessages24h) || 0;
  if (scam >= THRESHOLDS.scamMessagesPerDay) {
    out.push({
      level: 'warn',
      code: 'scam_messages',
      message: `${scam} chat messages were flagged as possible advance-payment scams in the last 24 hours. A scam campaign may be running. Check the reports and the newest listings.`,
    });
  }
  const waiting = Number(d.reportsWaiting) || 0;
  if (waiting > 0) {
    out.push({
      level: waiting >= THRESHOLDS.reportsWaitingWarn ? 'warn' : 'info',
      code: 'reports_waiting',
      message: `${waiting} report${waiting === 1 ? ' has' : 's have'} been open for more than 48 hours. Reporters are waiting for a decision.`,
    });
  }
  const pending = Number(d.listingsWaiting) || 0;
  if (pending > 0) {
    out.push({
      level: pending >= THRESHOLDS.listingsWaitingWarn ? 'warn' : 'info',
      code: 'listings_waiting',
      message: `${pending} listing${pending === 1 ? ' has' : 's have'} been waiting for approval for more than 24 hours. Sellers are waiting to go live.`,
    });
  }
  const receipts = Number(d.receiptsWaiting) || 0;
  if (receipts > 0) {
    out.push({
      level: receipts >= THRESHOLDS.receiptsWaitingWarn ? 'warn' : 'info',
      code: 'receipts_waiting',
      message: `${receipts} viewing payment receipt${receipts === 1 ? ' has' : 's have'} been waiting for review for more than 24 hours. Buyers are waiting for a decision.`,
    });
  }
  const verifs = Number(d.verificationsWaiting) || 0;
  if (verifs > 0) {
    out.push({
      level: verifs >= THRESHOLDS.verificationsWaitingWarn ? 'warn' : 'info',
      code: 'verifications_waiting',
      message: `${verifs} seller verification request${verifs === 1 ? ' has' : 's have'} been waiting for more than 48 hours. Sellers are waiting for a decision.`,
    });
  }
  const aWait = Number(d.auctionsWaiting) || 0;
  if (aWait > 0) {
    out.push({
      level: aWait >= THRESHOLDS.auctionsWaitingWarn ? 'warn' : 'info',
      code: 'auctions_waiting',
      message: `${aWait} auction${aWait === 1 ? ' has' : 's have'} been waiting for approval for more than 24 hours. Sellers are waiting to open bidding.`,
    });
  }
  const payRev = Number(d.paymentsReview) || 0;
  if (payRev > 0) {
    out.push({
      level: payRev >= THRESHOLDS.paymentsReviewWarn ? 'warn' : 'info',
      code: 'payments_review',
      message: `${payRev} payment${payRev === 1 ? ' has' : 's have'} been held for manual review for more than 24 hours. Customers have paid and are waiting.`,
    });
  }
  const unsettled = Number(d.auctionsUnsettled) || 0;
  if (unsettled > 0) {
    out.push({
      level: unsettled >= THRESHOLDS.auctionsUnsettledWarn ? 'warn' : 'info',
      code: 'auctions_unsettled',
      message: `${unsettled} auction${unsettled === 1 ? ' ended' : 's ended'} with a winner more than 7 days ago and ${unsettled === 1 ? 'is' : 'are'} not settled yet. Check that the sale was completed.`,
    });
  }
  const overdue = Number(d.auctionsOverdue) || 0;
  if (overdue > 0) {
    out.push({
      level: 'warn',
      code: 'auctions_overdue',
      message: `${overdue} live auction${overdue === 1 ? ' has' : 's have'} passed ${overdue === 1 ? 'its' : 'their'} end time by more than 10 minutes and ${overdue === 1 ? 'was' : 'were'} not closed. The automatic auction job may have stopped. Check the server logs.`,
    });
  }
  const offersLate = Number(d.offersOverdue) || 0;
  if (offersLate > 0) {
    out.push({
      level: 'warn',
      code: 'offers_overdue',
      message: `${offersLate} open offer${offersLate === 1 ? ' is' : 's are'} more than 45 minutes past ${offersLate === 1 ? 'its' : 'their'} expiry time and ${offersLate === 1 ? 'was' : 'were'} not closed. The automatic offer job may have stopped. Check the server logs.`,
    });
  }
  const listingsLate = Number(d.listingsOverdue) || 0;
  if (listingsLate > 0) {
    out.push({
      level: 'warn',
      code: 'listings_overdue',
      message: `${listingsLate} published listing${listingsLate === 1 ? ' is' : 's are'} more than 3 hours past ${listingsLate === 1 ? 'its' : 'their'} expiry time and still online. The automatic listing expiry job may have stopped. Check the server logs.`,
    });
  }
  const promosLate = Number(d.promotionsOverdue) || 0;
  if (promosLate > 0) {
    out.push({
      level: 'info',
      code: 'promotions_overdue',
      message: `${promosLate} listing${promosLate === 1 ? ' has' : 's have'} a promotion that ended more than 45 minutes ago and ${promosLate === 1 ? 'was' : 'were'} not cleared. The automatic promotion job may have stopped. Search already ignores ended promotions, but sellers are not told. Check the server logs.`,
    });
  }
  const silent = (Array.isArray(d.silentJobs) ? d.silentJobs : []).filter((n) => typeof n === 'string' && n).slice(0, 10);
  if (silent.length > 0) {
    out.push({
      level: 'info',
      code: 'jobs_silent',
      message: `${silent.length === 1 ? 'This background job has' : 'These background jobs have'} not run for much longer than ${silent.length === 1 ? 'its' : 'their'} schedule: ${silent.join(', ')}. The server may have been asleep or the job may have stopped. Check the server logs.`,
    });
  }
  if (d.emailFailing === true) {
    out.push({
      level: 'warn',
      code: 'email_failing',
      message: 'Recent emails could not be delivered. Sign-in alerts, password resets and weekly emails may not be reaching people. Check the mail settings and run the email test (npm run test:email).',
    });
  }
  const signups = Number(d.signups1h) || 0;
  if (signups >= THRESHOLDS.signupsPerHour) {
    out.push({
      level: 'warn',
      code: 'signups_burst',
      message: `${signups} new accounts were created in the last hour. That is far more than usual. Automatic sign-ups may be running. Check the newest accounts and the sign-in addresses below.`,
    });
  }
  const newListings = Number(d.listings1h) || 0;
  if (newListings >= THRESHOLDS.listingsPerHour) {
    out.push({
      level: 'warn',
      code: 'listings_burst',
      message: `${newListings} new listings were created in the last hour. That is far more than usual. Someone may be flooding the site with spam. Check the newest listings.`,
    });
  }
  const refused = Number(d.signupsRefused1h) || 0;
  if (refused >= THRESHOLDS.signupsRefusedPerHour) {
    out.push({
      level: 'warn',
      code: 'signup_probing',
      message: `${refused} sign-ups were refused in the last hour because the address already has an account. Someone may be checking which addresses are registered. Check the sign-in addresses below and the sign-up rate limit.`,
    });
  }
  const resets = Number(d.resetRequests1h) || 0;
  if (resets >= THRESHOLDS.resetRequestsPerHour) {
    out.push({
      level: 'warn',
      code: 'reset_flood',
      message: `${resets} password-reset requests were made in the last hour. That is far more than usual. Someone may be testing many addresses or flooding inboxes. Check the reset-request addresses below.`,
    });
  }
  const mfaOff = Number(d.mfaDisabled24h) || 0;
  if (mfaOff >= THRESHOLDS.mfaDisabledPerDay) {
    out.push({
      level: 'warn',
      code: 'mfa_disabled',
      message: `Two-factor was switched off ${mfaOff} times in the last 24 hours. That is more than usual and can mean accounts are being taken over. Check the audit log.`,
    });
  }
  const mfaLock = Number(d.mfaLocked24h) || 0;
  if (mfaLock >= THRESHOLDS.mfaLockedPerDay) {
    out.push({
      level: 'warn',
      code: 'mfa_locked',
      message: `${mfaLock} accounts were locked out of two-factor codes in the last 24 hours after repeated wrong codes. Someone who knows those passwords may be trying to get in. Check the audit log.`,
    });
  }
  const pwFail = Number(d.passwordChangeFailed24h) || 0;
  if (pwFail >= THRESHOLDS.passwordChangeFailuresPerDay) {
    out.push({
      level: 'warn',
      code: 'password_change_failures',
      message: `${pwFail} password changes were refused in the last 24 hours because the current password was wrong. Someone using a stolen session may be trying to lock an owner out. Check the audit log.`,
    });
  }
  const resetsDone = Number(d.resetsCompleted24h) || 0;
  if (resetsDone >= THRESHOLDS.resetsCompletedPerDay) {
    out.push({
      level: 'warn',
      code: 'resets_completed',
      message: `${resetsDone} password resets were finished in the last 24 hours. That is more than usual and can mean email accounts are being used to take over accounts. Check the audit log.`,
    });
  }
  const viewedRecords = Number(d.recordsViewed24h) || 0;
  if (viewedRecords >= THRESHOLDS.recordsViewedPerDay) {
    out.push({
      level: 'warn',
      code: 'records_viewed',
      message: `Administrators opened ${viewedRecords} private records (seller verification records or account activity histories) in the last 24 hours. That is more than usual. An administrator account may be misused. Check the audit log.`,
    });
  }
  const exportsDone = Number(d.adminExports24h) || 0;
  if (exportsDone >= THRESHOLDS.adminExportsPerDay) {
    out.push({
      level: 'warn',
      code: 'admin_exports',
      message: `The audit log or the revenue report was downloaded ${exportsDone} times in the last 24 hours. That is more than usual. Data may be taken out through an administrator account. Check the audit log.`,
    });
  }
  const suspended = Number(d.suspensions24h) || 0;
  if (suspended >= THRESHOLDS.suspensionsPerDay) {
    out.push({
      level: 'warn',
      code: 'suspensions_burst',
      message: `${suspended} accounts were suspended in the last 24 hours. That is more than usual. An administrator account may be misused, or a mistake is being repeated. Check the audit log.`,
    });
  }
  const removed = Number(d.removals24h) || 0;
  if (removed >= THRESHOLDS.removalsPerDay) {
    out.push({
      level: 'warn',
      code: 'removals_burst',
      message: `${removed} listings were removed by administrators in the last 24 hours. That is more than usual. An administrator account may be misused, or a mistake is being repeated. Check the audit log.`,
    });
  }
  const refunds = Number(d.refundsWaiting) || 0;
  if (refunds > 0) {
    out.push({
      level: 'warn',
      code: 'refunds_waiting',
      message: `${refunds} paid promotion${refunds === 1 ? '' : 's'} could not start and ${refunds === 1 ? 'has' : 'have'} not been refunded after 24 hours. Money is owed to ${refunds === 1 ? 'a seller' : 'sellers'}.`,
    });
  }
  if (d.lockedNow >= THRESHOLDS.lockedNow) {
    out.push({ level: 'info', code: 'many_locked', message: `${d.lockedNow} accounts are locked right now after repeated failed sign-ins.` });
  }
  return out;
}

const MIN = 60000;
const DAY_MS = 86400000;

/**
 * Which jobs have gone quiet? Each job's lock row records lastRunAt every time the job
 * starts (older rows without it fall back to their last-updated time), so it is a heartbeat. A job counts as silent only when it
 * is switched on, has run at least once before (a row exists), and its last run is
 * older than the allowed gap. Names only: no data about people.
 * @param {{ name: string, lastRunAt?: any, updatedAt?: any }[]} locks
 * @param {Date} now
 * @param {{ viewingSweepEnabled?: boolean, viewingSweepMinutes?: number, sellerDigestEnabled?: boolean, buyerDigestEnabled?: boolean }} s
 * @returns {string[]}
 */
function silentJobs(locks, now, s = {}) {
  const last = new Map();
  for (const l of Array.isArray(locks) ? locks : []) {
    const at = l && (l.lastRunAt || l.updatedAt);
    if (l && typeof l.name === 'string' && at) last.set(l.name, new Date(at).getTime());
  }
  const minutes = Number.isFinite(s.viewingSweepMinutes) && s.viewingSweepMinutes > 0 ? s.viewingSweepMinutes : 15;
  const rules = [
    { name: 'viewing-sweep', on: s.viewingSweepEnabled !== false, maxGap: Math.max(45 * MIN, 3 * minutes * MIN) },
    { name: 'seller-digest', on: s.sellerDigestEnabled !== false, maxGap: 8 * DAY_MS },
    { name: 'buyer-digest', on: s.buyerDigestEnabled !== false, maxGap: 8 * DAY_MS },
  ];
  const t = now.getTime();
  return rules.filter((r) => r.on && last.has(r.name) && t - last.get(r.name) > r.maxGap).map((r) => r.name);
}

/** Keep only well-formed, positive rows, biggest first, at most 5. */
function cleanTopIps(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && typeof r._id === 'string' && r._id && Number.isFinite(r.count) && r.count > 0)
    .map((r) => ({ ip: r._id, count: r.count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}

module.exports = { THRESHOLDS, buildWarnings, cleanTopIps, silentJobs };

// =============================================================
// END OF FILE: backend/src/services/securityOverview.js
// PROJECT: Rotavo Motors
// =============================================================