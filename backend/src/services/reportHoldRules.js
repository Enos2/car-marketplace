// =============================================================
// FILE: backend/src/services/reportHoldRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   When should a live listing be held for review because buyers reported
//   it? (pure rules, no database, tested)
//
//   A live listing is held (sent back to "pending" for a moderator) when
//   at least HOLD_THRESHOLD DIFFERENT people have reported it with a serious
//   reason (fraud, inaccurate, inappropriate) in the last WINDOW_DAYS, and
//   since it was last approved. Only reports that cannot be cheaply faked
//   count:
//     - the reporter is signed in (guests are still recorded, but not counted),
//     - the account is active, its email is verified and it is at least
//       MIN_ACCOUNT_AGE_DAYS old,
//     - the reporter is not the listing's own seller.
//   Each person counts once, however many reports they send. Holding is only
//   a pause: a moderator decides, and approving the listing again starts the
//   count from zero. Nothing is deleted.
// =============================================================

'use strict';

const HOLD_THRESHOLD = 3;
const WINDOW_DAYS = 30;
const MIN_ACCOUNT_AGE_DAYS = 7;
const HOLD_REASONS = ['fraud', 'inaccurate', 'inappropriate'];
const DAY_MS = 24 * 60 * 60 * 1000;

/** True when this reporter's word counts towards a hold. */
function isTrustedReporter(user, now = new Date()) {
  if (!user || user.status !== 'active' || !user.emailVerifiedAt || !user.createdAt) return false;
  return now.getTime() - new Date(user.createdAt).getTime() >= MIN_ACCOUNT_AGE_DAYS * DAY_MS;
}

/**
 * @param {{ status:string, seller:*, publishedAt?:Date|null }} vehicle
 * @param {Array<{reportedBy:*, reason:string, createdAt:Date}>} reports open reports about this listing
 * @param {Map<string,object>|Object<string,object>} reporters users by id
 * @returns {{ hold:boolean, count:number }}
 */
function evaluate(vehicle, reports, reporters, now = new Date()) {
  const lookup = (id) => (reporters instanceof Map ? reporters.get(id) : (reporters || {})[id]);
  if (!vehicle || vehicle.status !== 'published') return { hold: false, count: 0 };

  const windowStart = now.getTime() - WINDOW_DAYS * DAY_MS;
  const since = Math.max(windowStart, vehicle.publishedAt ? new Date(vehicle.publishedAt).getTime() : 0);
  const people = new Set();
  for (const r of Array.isArray(reports) ? reports : []) {
    if (!r || !r.reportedBy || !HOLD_REASONS.includes(r.reason)) continue;
    const who = String(r.reportedBy);
    if (who === String(vehicle.seller)) continue;
    if (new Date(r.createdAt).getTime() < since) continue;
    if (!isTrustedReporter(lookup(who), now)) continue;
    people.add(who);
  }
  return { hold: people.size >= HOLD_THRESHOLD, count: people.size };
}

module.exports = { HOLD_THRESHOLD, WINDOW_DAYS, MIN_ACCOUNT_AGE_DAYS, HOLD_REASONS, isTrustedReporter, evaluate };

// =============================================================
// END OF FILE: backend/src/services/reportHoldRules.js
// PROJECT: Rotavo Motors
// =============================================================