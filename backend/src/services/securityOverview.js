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
});

/**
 * @param {{ failed24h: number, locked24h: number, mfaFailed24h: number, failed7d: number,
 *           emailChangeFailed24h?: number, emailChanged24h?: number, scamMessages24h?: number, reportsWaiting?: number, listingsWaiting?: number, lockedNow: number, reuseFamilies7d: number,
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