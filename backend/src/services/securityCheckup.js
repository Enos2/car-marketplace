// =============================================================
// FILE: backend/src/services/securityCheckup.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "Security checkup" on the account security page: a short list of
//   things that make the signed-in person's OWN account safer, each marked
//   done ("ok") or worth doing ("todo"), with one plain sentence.
//
//   Checks:
//     email          the email address is confirmed
//     twoFactor      two-factor authentication is on
//     backupCodes    (only when two-factor is on) at least 3 backup codes are left
//     passwordAge    the password was set or changed within the last year
//     devices        signed in on 3 devices or fewer
//     failedAttempts no wrong password or code attempts in the last 7 days
//
//   Only counts and yes/no answers go in; only fixed sentences and counts
//   come out. No secret, hash, code, token or address is ever part of it.
//   Pure functions here; the controller does the database reads.
// =============================================================

'use strict';

const DAY_MS = 86400000;
const PASSWORD_MAX_AGE_DAYS = 365;
const MAX_DEVICES = 3;
const MIN_BACKUP_CODES = 3;
const FAILED_WINDOW_DAYS = 7;

/** Audit actions that count as "someone got it wrong". */
const FAILED_ACTIONS = Object.freeze([
  'auth.login.failed',
  'auth.mfa.failed',
  'auth.password.change.failed',
  'auth.email.change.failed',
  'auth.login.locked',
  'auth.mfa.locked',
]);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * @param {object} p
 * @param {{ emailVerifiedAt?: Date|null, mfa?: { enabled?: boolean }, passwordChangedAt?: Date|null, createdAt?: Date|null, role?: string }} p.user
 * @param {number} p.sessionCount signed-in devices
 * @param {number} p.failedRecent wrong attempts in the last FAILED_WINDOW_DAYS days
 * @param {number} p.backupCodesLeft unused backup codes (only counted when two-factor is on)
 * @param {Date} [p.now]
 */
function buildCheckup({ user, sessionCount = 0, failedRecent = 0, backupCodesLeft = 0, now = new Date() }) {
  const u = user || {};
  const mfaOn = !!(u.mfa && u.mfa.enabled);
  const items = [];

  items.push(
    u.emailVerifiedAt
      ? { id: 'email', status: 'ok', title: 'Email address confirmed', detail: 'We can reach you if something looks wrong.' }
      : { id: 'email', status: 'todo', title: 'Confirm your email address', detail: 'Without a confirmed address we cannot reliably warn you about problems or help you recover the account.' }
  );

  items.push(
    mfaOn
      ? { id: 'twoFactor', status: 'ok', title: 'Two-factor authentication is on', detail: 'A stolen password alone cannot open your account.' }
      : { id: 'twoFactor', status: 'todo', title: 'Turn on two-factor authentication', detail: 'It is the single best protection: a stolen password alone will no longer be enough.' }
  );

  if (mfaOn) {
    const left = Math.max(0, Number(backupCodesLeft) || 0);
    items.push(
      left >= MIN_BACKUP_CODES
        ? { id: 'backupCodes', status: 'ok', title: 'Backup codes available', detail: `${plural(left, 'backup code', 'backup codes')} left for emergencies.` }
        : { id: 'backupCodes', status: 'todo', title: 'Make new backup codes', detail: `Only ${plural(left, 'backup code is', 'backup codes are')} left. Make a new set so you cannot be locked out if you lose your phone.` }
    );
  }

  const since = u.passwordChangedAt || u.createdAt;
  const ageDays = since ? Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS) : 0;
  items.push(
    ageDays > PASSWORD_MAX_AGE_DAYS
      ? { id: 'passwordAge', status: 'todo', title: 'Choose a new password', detail: 'Your password has not changed for over a year. A fresh, unique one is safer.' }
      : { id: 'passwordAge', status: 'ok', title: 'Password is recent', detail: 'Your password was set or changed within the last year.' }
  );

  const devices = Math.max(0, Number(sessionCount) || 0);
  items.push(
    devices > MAX_DEVICES
      ? { id: 'devices', status: 'todo', title: 'End sign-ins you do not use', detail: `You are signed in on ${devices} devices. End the ones you no longer use in the list below.` }
      : { id: 'devices', status: 'ok', title: 'Few signed-in devices', detail: `${plural(devices, 'device is', 'devices are')} signed in.` }
  );

  const failed = Math.max(0, Number(failedRecent) || 0);
  items.push(
    failed > 0
      ? { id: 'failedAttempts', status: 'todo', title: 'Wrong attempts on your account', detail: `${plural(failed, 'wrong password or code attempt', 'wrong password or code attempts')} in the last ${FAILED_WINDOW_DAYS} days. If it was not you, change your password.` }
      : { id: 'failedAttempts', status: 'ok', title: 'No wrong attempts lately', detail: `No wrong password or code attempts in the last ${FAILED_WINDOW_DAYS} days.` }
  );

  const done = items.filter((i) => i.status === 'ok').length;
  const todo = items.length - done;
  const level = todo === 0 ? 'good' : todo <= 2 ? 'fair' : 'weak';
  return { done, total: items.length, level, items };
}

module.exports = { buildCheckup, FAILED_ACTIONS, FAILED_WINDOW_DAYS, PASSWORD_MAX_AGE_DAYS, MAX_DEVICES, MIN_BACKUP_CODES };

// =============================================================
// END OF FILE: backend/src/services/securityCheckup.js
// PROJECT: Rotavo Motors
// =============================================================