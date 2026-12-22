// =============================================================
// FILE: backend/src/services/accountActivity.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Recent activity" on the account security page: the last security
//   events of the signed-in person's OWN account, so a break-in attempt
//   or an unknown change is visible without waiting for an email.
//
//   Only a fixed list of actions is shown, each with a plain-English
//   label. For each event the person sees: what happened, when, the
//   device (browser and system) and a shortened address. Nothing else
//   from the audit record (its metadata, ids or raw User-Agent) is
//   returned. Events the person did not cause (failed sign-ins, locked
//   account) are marked "attention" so the page can highlight them.
//
//   Pure functions here; the controller does the database read.
// =============================================================

'use strict';

const { deviceLabel, maskIp } = require('./signInAlertService');

const LIMIT = 30;
const EXPORT_LIMIT = 500;

/** action -> label and whether it deserves attention. */
const EVENTS = Object.freeze({
  'auth.login.success': { label: 'Signed in', attention: false },
  'auth.login.failed': { label: 'Wrong password entered', attention: true },
  'auth.login.locked': { label: 'Sign-in blocked: account temporarily locked', attention: true },
  'auth.mfa.failed': { label: 'Wrong two-factor code entered', attention: true },
  'auth.mfa.locked': { label: 'Two-factor sign-in blocked: account temporarily locked', attention: true },
  'auth.logout.all': { label: 'Signed out of every device', attention: false },
  'auth.session.revoked': { label: 'A device was signed out', attention: false },
  'auth.password.changed': { label: 'Password changed', attention: false },
  'auth.password.change.failed': { label: 'Password change refused: current password was wrong', attention: true },
  'auth.password.reset.requested': { label: 'Password reset link requested', attention: false },
  'auth.password.reset': { label: 'Password reset with an emailed link', attention: false },
  'auth.mfa.enabled': { label: 'Two-factor authentication turned on', attention: false },
  'auth.mfa.disabled': { label: 'Two-factor authentication turned off', attention: false },
  'auth.mfa.backup_codes.regenerated': { label: 'Backup codes replaced', attention: false },
  'auth.email.verified': { label: 'Email address confirmed', attention: false },
  'auth.email.change.requested': { label: 'Email address change requested', attention: false },
  'auth.email.changed': { label: 'Email address changed', attention: false },
  'auth.email.change.failed': { label: 'Email address change refused: password was wrong', attention: true },
  'auth.refresh.reuse_detected': { label: 'An old sign-in token was reused, so those sessions were ended', attention: true },
});

const ACTIONS = Object.freeze(Object.keys(EVENTS));

/**
 * Turn audit rows into what the browser may see.
 * @param {object[]} rows audit records, newest first
 * @param {number} [limit] how many events to return (the page shows LIMIT; the download allows EXPORT_LIMIT)
 */
function buildActivity(rows, limit = LIMIT) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const e = r && EVENTS[r.action];
    if (!e) continue;
    out.push({
      at: r.createdAt,
      label: e.label,
      attention: e.attention,
      device: r.userAgent ? deviceLabel(r.userAgent) : '',
      address: r.ip ? maskIp(r.ip) : '',
    });
  }
  return out.slice(0, limit);
}

module.exports = { EVENTS, ACTIONS, LIMIT, EXPORT_LIMIT, buildActivity };

// =============================================================
// END OF FILE: backend/src/services/accountActivity.js
// PROJECT: Rotavo Motors
// =============================================================