// =============================================================
// FILE: backend/src/services/reviewInvites.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Three days after a seller records a viewing as "completed", the buyer
//   gets ONE reminder to rate the seller, unless they already did.
//
//   Which viewings: bookingStatus "completed", outcome recorded between 3 and
//   14 days ago (outcomeRecordedAt), no reminder sent yet (reviewNudgedAt).
//   Viewings completed before this feature existed have no outcomeRecordedAt
//   and are simply never reminded.
//   Skipped: buyers who already reviewed that seller (even a removed review
//   counts, so nobody is nagged after a moderation decision). Several viewings
//   with the same seller give ONE reminder per sweep, and the other viewings
//   are marked as handled.
//   Each viewing is claimed with an atomic update first, so two servers can
//   not both send. The text has no names, amounts or contact details.
//   Called from the viewing sweep (services/viewingSweep.js).
// =============================================================

'use strict';

const logger = require('../utils/logger');

const INVITE_AFTER_DAYS = 3;
const INVITE_MAX_AGE_DAYS = 14;
const BATCH = 500;
const DAY_MS = 86400000;

function inviteMessage(sellerId) {
  return {
    type: 'viewing.followup',
    title: 'Rate your seller',
    body: 'You visited a car a few days ago. Your rating helps other buyers choose with confidence.',
    link: `/sellers/${sellerId}`,
  };
}

/**
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendReviewInvites({ Viewing, Review, notify, now = new Date() }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };
  const rows = await Viewing.find({
    bookingStatus: 'completed',
    reviewNudgedAt: null,
    outcomeRecordedAt: {
      $gte: new Date(now.getTime() - INVITE_MAX_AGE_DAYS * DAY_MS),
      $lte: new Date(now.getTime() - INVITE_AFTER_DAYS * DAY_MS),
    },
  }).select('_id buyer seller').limit(BATCH);
  out.examined = rows.length;
  if (!rows.length) return out;

  // Who already reviewed whom (one query for the whole batch).
  const reviewed = new Set();
  const existing = await Review.find({
    buyer: { $in: rows.map((v) => v.buyer) },
    seller: { $in: rows.map((v) => v.seller) },
  }).select('buyer seller').lean();
  for (const r of existing || []) reviewed.add(`${r.buyer}:${r.seller}`);

  const invitedPairs = new Set();
  for (const v of rows) {
    try {
      const pair = `${v.buyer}:${v.seller}`;
      // Claim first: whatever happens next, this viewing is never looked at again.
      const claim = await Viewing.updateOne(
        { _id: v._id, bookingStatus: 'completed', reviewNudgedAt: null },
        { $set: { reviewNudgedAt: now } }
      );
      if (!claim || !claim.modifiedCount) { out.skipped += 1; continue; }
      if (!v.buyer || !v.seller || reviewed.has(pair) || invitedPairs.has(pair)) { out.skipped += 1; continue; }
      invitedPairs.add(pair);
      await notify(v.buyer, inviteMessage(v.seller));
      out.sent += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Review invite failed for one viewing', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = { INVITE_AFTER_DAYS, INVITE_MAX_AGE_DAYS, inviteMessage, sendReviewInvites };

// =============================================================
// END OF FILE: backend/src/services/reviewInvites.js
// PROJECT: Rotavo Motors
// =============================================================