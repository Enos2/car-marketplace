// =============================================================
// FILE: backend/src/services/promotionRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure rules for promoted listings (no database).
//
//   A seller can promote a PUBLISHED listing for a fixed number of days
//   (PROMOTION_DAYS, default 7). While active it is shown at the top of
//   the first page of the default search with a "Promoted" label, in one
//   of PROMOTED_SLOTS (3) places. A seller may have at most
//   PROMOTION_MAX_ACTIVE (default 2) promotions at the same time. An
//   active promotion cannot be extended or restarted, and it ends by
//   itself (nothing needs to run): the search only counts promotions
//   whose end date is in the future. Editing a live listing's details
//   sends it back to review and ends its promotion. A moderator can
//   switch any promotion off.
//
//   windowFor() works out how a page of results is split between the
//   promoted places (always first) and the normal results, so page 2 and
//   later never repeat or skip a car.
//
//   Payment is not part of this yet. When it is added, promoteVehicle
//   will take a paid order instead of being free.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const PROMOTED_SLOTS = 3;

function isActive(vehicle, now = new Date()) {
  return !!vehicle && vehicle.status === 'published' && !!vehicle.promotedUntil &&
    new Date(vehicle.promotedUntil).getTime() > now.getTime();
}

/** @throws {ApiError} 409 when this listing cannot be promoted right now */
function assertCanPromote(vehicle, now = new Date()) {
  if (!vehicle || vehicle.status !== 'published') {
    throw ApiError.conflict('Only a live listing can be promoted').withCode('NOT_PUBLISHED');
  }
  if (isActive(vehicle, now)) {
    throw ApiError.conflict('This listing is already promoted').withCode('ALREADY_PROMOTED');
  }
}

function endsAt(now = new Date(), days = 7) {
  return new Date(now.getTime() + days * 86400000);
}

/**
 * Split one page of results between the promoted places and normal results.
 * @param {number} skip   how many results come before this page
 * @param {number} limit  page size
 * @param {number} promotedCount how many promoted cars exist (0 to PROMOTED_SLOTS)
 * @returns {{ promotedFrom: number, promotedTo: number, regularSkip: number, regularLimit: number }}
 *   promoted.slice(promotedFrom, promotedTo) then regular skip/limit
 */
function windowFor(skip, limit, promotedCount) {
  const k = Math.max(0, promotedCount);
  const from = Math.min(skip, k);
  const to = Math.min(skip + limit, k);
  return {
    promotedFrom: from,
    promotedTo: to,
    regularSkip: Math.max(0, skip - k),
    regularLimit: Math.max(0, limit - (to - from)),
  };
}

module.exports = { PROMOTED_SLOTS, isActive, assertCanPromote, endsAt, windowFor };

// =============================================================
// END OF FILE: backend/src/services/promotionRules.js
// PROJECT: Rotavo Motors
// =============================================================
