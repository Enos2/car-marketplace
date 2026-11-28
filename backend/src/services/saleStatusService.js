// =============================================================
// FILE: backend/src/services/saleStatusService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller's "this car is reserved / sold" workflow. Pure rules.
//
//       published --reserve--> reserved --unreserve--> published
//       published --sold-----> sold
//       reserved  --sold-----> sold
//
//   "sold" is final for the seller (an administrator can still act on
//   it). A reserved or sold listing stays viewable by link, with its
//   status, but is hidden from search and cannot receive new enquiries.
//   Reserved listings do not expire while reserved.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const ACTIONS = ['reserve', 'unreserve', 'sold'];

const TRANSITIONS = {
  published: { reserve: 'reserved', sold: 'sold' },
  reserved: { unreserve: 'published', sold: 'sold' },
};

/** Statuses a visitor can open by direct link. */
const PUBLIC_DETAIL_STATUSES = ['published', 'reserved', 'sold'];

function nextSaleStatus(current, action) {
  if (!ACTIONS.includes(action)) throw ApiError.badRequest(`Action must be one of: ${ACTIONS.join(', ')}`);
  const next = TRANSITIONS[current] && TRANSITIONS[current][action];
  if (!next) {
    throw ApiError.conflict(`A ${current} listing cannot be marked "${action}"`).withCode('INVALID_TRANSITION');
  }
  return next;
}

/** Fields to $set for a transition (timestamps, and no longer featured/expiring when sold). */
function fieldsFor(next, now = new Date()) {
  if (next === 'reserved') return { status: 'reserved', reservedAt: now };
  if (next === 'sold') return { status: 'sold', soldAt: now, featured: false, expiresAt: null };
  return { status: 'published', reservedAt: null };
}

module.exports = { ACTIONS, TRANSITIONS, PUBLIC_DETAIL_STATUSES, nextSaleStatus, fieldsFor };

// =============================================================
// END OF FILE: backend/src/services/saleStatusService.js
// PROJECT: Rotavo Motors
// =============================================================
