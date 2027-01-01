// =============================================================
// FILE: backend/src/services/adminAccountActivity.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   What an administrator sees when they open one account's security
//   activity (for a reported break-in or a stolen-session worry).
//
//   buildAccountView(user, ownRows, adminRows, now) gives:
//     state   yes/no facts only: role, status, locked right now, two-factor
//             on, email confirmed.
//     events  the account's own security events (the same fixed list and
//             plain labels the owner sees, with a shortened address and the
//             device) mixed, newest first, with actions an administrator took
//             on the account (suspended, reactivated, signed out everywhere,
//             lockout cleared). An administrator's action is shown as "by an
//             administrator": never which administrator, never the reason.
//   Never returned: email, phone, password data, tokens, full addresses, the
//   raw browser string, ids, or any audit metadata.
// =============================================================

'use strict';

const { buildActivity } = require('./accountActivity');

const ADMIN_EVENTS = Object.freeze({
  'user.suspend': 'Suspended by an administrator',
  'user.reactivate': 'Reactivated by an administrator',
  'user.signout': 'Signed out of every device by an administrator',
  'user.unlock': 'Sign-in lockout cleared by an administrator',
});

const ADMIN_ACTIONS = Object.freeze(Object.keys(ADMIN_EVENTS));
const LIMIT = 50;

/**
 * @param {{ role?: string, status?: string, lockedUntil?: any, emailVerifiedAt?: any, mfa?: { enabled?: boolean } }} user
 * @param {object[]} ownRows audit rows where the account was the actor, newest first
 * @param {object[]} adminRows audit rows where an administrator acted on the account, newest first
 * @param {Date} [now]
 */
function buildAccountView(user, ownRows, adminRows, now = new Date()) {
  const u = user || {};
  const state = {
    role: String(u.role || ''),
    status: String(u.status || ''),
    locked: !!(u.lockedUntil && new Date(u.lockedUntil) > now),
    mfaEnabled: !!(u.mfa && u.mfa.enabled),
    emailConfirmed: !!u.emailVerifiedAt,
  };
  const own = buildActivity(ownRows, LIMIT).map((e) => ({ ...e, byAdmin: false }));
  const byAdmin = [];
  for (const r of Array.isArray(adminRows) ? adminRows : []) {
    const label = r && ADMIN_EVENTS[r.action];
    if (label) byAdmin.push({ at: r.createdAt, label, attention: false, device: '', address: '', byAdmin: true });
  }
  const events = [...own, ...byAdmin]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, LIMIT);
  return { state, events };
}

module.exports = { ADMIN_EVENTS, ADMIN_ACTIONS, LIMIT, buildAccountView };

// =============================================================
// END OF FILE: backend/src/services/adminAccountActivity.js
// PROJECT: Rotavo Motors
// =============================================================