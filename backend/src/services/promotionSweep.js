// =============================================================
// FILE: backend/src/services/promotionSweep.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tidies up promotions whose days have run out. Search already ignores
//   an ended promotion on its own (it only counts promotions that end in
//   the future), so this job is housekeeping: it clears the dates and
//   tells the seller their promotion ended, so they can promote again.
//
//   Each listing is cleared with ONE conditional update (still ended, and
//   still the same promotion), so running the sweep twice, or two servers
//   running it at once, cannot clear a promotion that was just restarted
//   and cannot send the notice twice. No extra field is needed: once the
//   dates are cleared the listing no longer matches the search below.
//   Only listings that are still live get a notice; a sold or removed car
//   is cleared quietly. The model and notify function are passed in so it
//   can be tested without a database.
// =============================================================

'use strict';

const BATCH = 200;

/**
 * @param {object} deps
 * @param {object} deps.Vehicle  model with find() and updateOne()
 * @param {(userId: any, payload: object) => Promise<any>} deps.notify
 * @param {Date} [deps.now]
 * @returns {Promise<{ examined: number, cleared: number, notified: number }>}
 */
async function sweepPromotions({ Vehicle, notify, now = new Date() }) {
  const due = await Vehicle.find({ promotedUntil: { $ne: null, $lte: now } })
    .select('_id seller status year make model promotedUntil promotedAt')
    .limit(BATCH)
    .lean();

  let cleared = 0;
  let notified = 0;
  for (const v of due) {
    const res = await Vehicle.updateOne(
      { _id: v._id, promotedUntil: v.promotedUntil, promotedAt: v.promotedAt },
      { $set: { promotedUntil: null, promotedAt: null } }
    );
    if (!res || !res.modifiedCount) continue;
    cleared += 1;
    if (v.status !== 'published') continue;
    notified += 1;
    const label = [v.year, v.make, v.model].filter(Boolean).join(' ');
    notify(v.seller, {
      type: 'listing.renewed',
      title: 'Your promotion ended',
      body: `The promotion of your ${label} has ended. You can promote it again from My listings.`,
      link: '/seller/listings',
    });
  }
  return { examined: due.length, cleared, notified };
}

module.exports = { sweepPromotions, BATCH };

// =============================================================
// END OF FILE: backend/src/services/promotionSweep.js
// PROJECT: Rotavo Motors
// =============================================================
