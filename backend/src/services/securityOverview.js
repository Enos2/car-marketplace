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
});

/**
 * @param {{ failed24h: number, locked24h: number, mfaFailed24h: number, failed7d: number,
 *           emailChangeFailed24h?: number, emailChanged24h?: number, scamMessages24h?: number, reportsWaiting?: number, listingsWaiting?: number, receiptsWaiting?: number, refundsWaiting?: number, verificationsWaiting?: number, auctionsUnsettled?: number, auctionsWaiting?: number, paymentsReview?: number, auctionsOverdue?: number, lockedNow: number, reuseFamilies7d: number,
 *           adminsWithoutMfa: {_id: any, name: string}[], topIps: {ip: string, count: number}[] }} d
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

/** Keep only well-formed, positive rows, biggest first, at most 5. */
function cleanTopIps(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && typeof r._id === 'string' && r._id && Number.isFinite(r.count) && r.count > 0)
    .map((r) => ({ ip: r._id, count: r.count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}

module.exports = { THRESHOLDS, buildWarnings, cleanTopIps };

// =============================================================
// END OF FILE: backend/src/services/securityOverview.js
// PROJECT: Rotavo Motors
// =============================================================