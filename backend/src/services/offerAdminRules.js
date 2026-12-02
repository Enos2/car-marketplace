// =============================================================
// FILE: backend/src/services/offerAdminRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules for the administrator's offer-dispute tools (no database).
//
//   A moderator can CANCEL an offer that is pending, countered or
//   accepted (for example a deal that fell through, an abusive message
//   or a seller who stopped replying). The offer ends as "withdrawn" and
//   the history records that an administrator did it, with the reason.
//   If the offer had been accepted, the car's reservation is released.
//   Offers that are already declined, withdrawn or expired cannot be cancelled.
//
//   Attention flags help the queue show what needs a look:
//     stale_deal           accepted more than 7 days ago and the car is
//                          still only reserved (the sale never completed)
//     vehicle_unavailable  an open or accepted offer on a car that is no
//                          longer published or reserved
//
//   A reason of 5 to 300 characters is required because both people
//   are shown it.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const STALE_DEAL_DAYS = 7;
const REASON_MIN = 5;
const REASON_MAX = 300;
const CANCELLABLE = ['pending', 'countered', 'accepted'];

/** @returns {string} the cleaned reason @throws {ApiError} 400 */
function cleanReason(value) {
  if (typeof value !== 'string') throw ApiError.badRequest('A reason is required').withCode('REASON_REQUIRED');
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (text.length < REASON_MIN) {
    throw ApiError.badRequest(`A reason of at least ${REASON_MIN} characters is required`).withCode('REASON_REQUIRED');
  }
  if (text.length > REASON_MAX) throw ApiError.badRequest(`The reason must be at most ${REASON_MAX} characters`);
  return text;
}

/** @returns {'withdrawn'} the status a cancelled offer ends in @throws {ApiError} 409 */
function cancelStatus(current) {
  if (!CANCELLABLE.includes(current)) {
    throw ApiError.conflict(`A ${current} offer cannot be cancelled`).withCode('INVALID_TRANSITION');
  }
  return 'withdrawn';
}

/** Cut-off date: accepted deals older than this are "stale". */
function staleCutoff(now = new Date(), days = STALE_DEAL_DAYS) {
  return new Date(now.getTime() - days * 86400000);
}

/** @param {{status:string, respondedAt?:Date}} offer @param {{status?:string}|null} vehicle */
function attentionFlags(offer, vehicle, now = new Date()) {
  const flags = [];
  const live = ['pending', 'countered', 'accepted'].includes(offer.status);
  if (
    offer.status === 'accepted' && offer.respondedAt &&
    new Date(offer.respondedAt).getTime() <= staleCutoff(now).getTime() &&
    vehicle && vehicle.status === 'reserved'
  ) {
    flags.push('stale_deal');
  }
  if (live && (!vehicle || !['published', 'reserved'].includes(vehicle.status))) {
    flags.push('vehicle_unavailable');
  }
  return flags;
}

module.exports = { STALE_DEAL_DAYS, REASON_MIN, REASON_MAX, CANCELLABLE, cleanReason, cancelStatus, staleCutoff, attentionFlags };

// =============================================================
// END OF FILE: backend/src/services/offerAdminRules.js
// PROJECT: Rotavo Motors
// =============================================================
