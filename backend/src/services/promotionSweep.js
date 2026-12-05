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
//
//   remindEndingPromotions() is the other half: about a day before a
//   promotion runs out, the seller gets ONE notice ("ends tomorrow"). It
//   is guarded by one conditional update on promoReminderSentAt, so two
//   servers or two sweeps never send it twice, and a promotion that was
//   restarted later gets its own notice.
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

const REMIND_HOURS = 24;

/**
 * @param {object} deps
 * @param {object} deps.Vehicle
 * @param {(userId: any, payload: object) => Promise<any>} deps.notify
 * @param {Date} [deps.now]
 * @param {number} [deps.hours] how far ahead to look
 * @returns {Promise<{ examined: number, reminded: number }>}
 */
async function remindEndingPromotions({ Vehicle, notify, now = new Date(), hours = REMIND_HOURS }) {
  const horizon = new Date(now.getTime() + hours * 3600000);
  const rows = await Vehicle.find({
    status: 'published',
    promotedUntil: { $gt: now, $lte: horizon },
  })
    .select('_id seller year make model promotedUntil promotedAt promoReminderSentAt')
    .limit(BATCH)
    .lean();

  let reminded = 0;
  for (const v of rows) {
    if (v.promoReminderSentAt && v.promotedAt && new Date(v.promoReminderSentAt) >= new Date(v.promotedAt)) continue;
    const res = await Vehicle.updateOne(
      {
        _id: v._id,
        promotedUntil: v.promotedUntil,
        promotedAt: v.promotedAt,
        $or: [{ promoReminderSentAt: null }, { promoReminderSentAt: { $lt: v.promotedAt } }],
      },
      { $set: { promoReminderSentAt: now } }
    );
    if (!res || !res.modifiedCount) continue;
    reminded += 1;
    const label = [v.year, v.make, v.model].filter(Boolean).join(' ');
    const hoursLeft = Math.max(1, Math.round((new Date(v.promotedUntil).getTime() - now.getTime()) / 3600000));
    Promise.resolve(notify(v.seller, {
      type: 'listing.renewed',
      title: 'Your promotion ends soon',
      body: `The promotion of your ${label} ends in about ${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}. When it ends you can promote it again from My listings.`,
      link: '/seller/listings',
    })).catch(() => {});
  }
  return { examined: rows.length, reminded };
}

module.exports = { sweepPromotions, remindEndingPromotions, BATCH, REMIND_HOURS };

// =============================================================
// END OF FILE: backend/src/services/promotionSweep.js
// PROJECT: Rotavo Motors
// =============================================================
