// =============================================================
// FILE: backend/src/services/notificationPrefsService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Which in-app notifications a user may switch off. Pure.
//   Security and account notices can NEVER be switched off, so a
//   person (or someone who took over their session) cannot silence
//   a sign-in alert or a moderation decision.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MUTABLE_TYPES = [
  'enquiry.new',
  'message.new',
  'review.new',
  'alert.savedSearch',
  'alert.priceDrop',
  'alert.savedCar',
  'review.reply',
  'auction.ending',
  'auction.bid',
  'listing.expiring',
  'listing.sold',
  'auction.outbid',
  'viewing.booked',
  'viewing.cancelled',
  'viewing.reminder',
  'viewing.followup',
  'offer.new',
  'offer.update',
];

/** @returns {string[]} the cleaned, de-duplicated list; throws 400 on unknown or protected types */
function cleanMuted(list) {
  if (!Array.isArray(list)) throw ApiError.badRequest('muted must be a list of notification types');
  const out = [];
  for (const t of list) {
    if (typeof t !== 'string' || !MUTABLE_TYPES.includes(t)) {
      throw ApiError.badRequest(`"${String(t).slice(0, 40)}" cannot be switched off`);
    }
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** @returns {boolean|undefined} undefined when not provided; throws 400 when not a real boolean */
function cleanEmailAlerts(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw ApiError.badRequest('emailAlerts must be true or false');
  return value;
}

function isMuted(prefs, type) {
  return !!(prefs && Array.isArray(prefs.muted) && MUTABLE_TYPES.includes(type) && prefs.muted.includes(type));
}

module.exports = { MUTABLE_TYPES, cleanMuted, cleanEmailAlerts, isMuted };

// =============================================================
// END OF FILE: backend/src/services/notificationPrefsService.js
// PROJECT: Rotavo Motors
// =============================================================