// =============================================================
// FILE: backend/src/services/offerSweep.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Closes offers whose 72 hours have passed. Each offer is closed with
//   one conditional update (still open AND still past its time), so a
//   buyer accepting at the same moment cannot be overwritten, and
//   running the sweep twice is harmless. Both sides get a notification.
//   The model and notify function are passed in so it can be tested
//   without a database.
// =============================================================

'use strict';

const BATCH = 200;

/**
 * @param {object} deps
 * @param {object} deps.Offer   model with find() and updateOne()
 * @param {(userId: any, payload: object) => Promise<any>} deps.notify
 * @param {Date} [deps.now]
 * @returns {Promise<{ examined: number, expired: number }>}
 */
async function sweepOffers({ Offer, notify, now = new Date() }) {
  const due = await Offer.find({ open: true, expiresAt: { $lte: now } })
    .select('_id buyer seller')
    .limit(BATCH)
    .lean();
  let expired = 0;
  for (const o of due) {
    const res = await Offer.updateOne(
      { _id: o._id, open: true, expiresAt: { $lte: now } },
      {
        $set: { status: 'expired', open: false, respondedAt: now },
        $push: { history: { by: 'system', action: 'expire', at: now } },
      }
    );
    if (!res || !res.modifiedCount) continue;
    expired += 1;
    const body = 'No reply came within 72 hours, so the offer has closed.';
    notify(o.buyer, { type: 'offer.update', title: 'Your offer expired', body, link: '/offers' });
    notify(o.seller, { type: 'offer.update', title: 'An offer expired', body, link: '/seller/offers' });
  }
  return { examined: due.length, expired };
}

module.exports = { sweepOffers, BATCH };

// =============================================================
// END OF FILE: backend/src/services/offerSweep.js
// PROJECT: Rotavo Motors
// =============================================================
