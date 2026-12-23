// =============================================================
// FILE: backend/src/services/offerReminders.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "This offer is about to close": an offer lives 72 hours (a counter-offer
//   restarts the clock). When less than LEAD_HOURS are left, the person who
//   has to answer gets ONE reminder:
//     a pending offer       -> the seller (accept, decline or counter)
//     a countered offer     -> the buyer  (accept or withdraw)
//   The other side is not bothered. Each offer is claimed with an atomic
//   update (so two servers cannot both send, and a status change in the
//   meantime stops it), and a counter-offer clears the claim so the new
//   clock gets its own reminder. The text names the car and the hours left;
//   it carries no amounts, messages or contact details.
//   Models and notify are passed in, so it is tested without a database.
//   Called from jobs/offerExpiryCron.js.
// =============================================================

'use strict';

const logger = require('../utils/logger');

const LEAD_HOURS = 12;
const BATCH = 500;
const HOUR_MS = 3600000;

/** Who has to answer an offer in this status, or null when nobody does. */
function whoActs(offer) {
  if (!offer) return null;
  if (offer.status === 'pending') return 'seller';
  if (offer.status === 'countered') return 'buyer';
  return null;
}

function isDue(offer, now = new Date(), leadHours = LEAD_HOURS) {
  if (!offer || !whoActs(offer) || offer.reminderSentAt || !offer.expiresAt) return false;
  const left = new Date(offer.expiresAt).getTime() - now.getTime();
  return left > 0 && left <= leadHours * HOUR_MS;
}

function hoursLeft(offer, now = new Date()) {
  return Math.max(1, Math.ceil((new Date(offer.expiresAt).getTime() - now.getTime()) / HOUR_MS));
}

function carLabel(vehicle) {
  const v = vehicle && typeof vehicle === 'object' ? vehicle : {};
  return [v.year, v.make, v.model].filter(Boolean).join(' ') || 'car';
}

function messageFor(offer, now) {
  const hours = hoursLeft(offer, now);
  const when = hours === 1 ? 'about 1 hour' : `about ${hours} hours`;
  const car = carLabel(offer.vehicle);
  if (whoActs(offer) === 'seller') {
    return {
      userId: offer.seller,
      title: 'An offer is about to close',
      body: `The offer on the ${car} closes in ${when}. Accept, decline or counter before then.`,
      link: '/seller/offers',
    };
  }
  return {
    userId: offer.buyer,
    title: 'A counter-offer is about to close',
    body: `The seller's counter-offer on the ${car} closes in ${when}. Accept or withdraw before then.`,
    link: '/offers',
  };
}

/**
 * @param {object} deps
 * @param {object} deps.Offer   model with find() and updateOne()
 * @param {(userId: any, payload: object) => Promise<any>} deps.notify
 * @param {Date} [deps.now]
 * @param {number} [deps.leadHours]
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendOfferReminders({ Offer, notify, now = new Date(), leadHours = LEAD_HOURS }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };
  const rows = await Offer.find({
    open: true,
    status: { $in: ['pending', 'countered'] },
    reminderSentAt: null,
    expiresAt: { $gt: now, $lte: new Date(now.getTime() + leadHours * HOUR_MS) },
  })
    .populate('vehicle', 'year make model')
    .limit(BATCH);
  out.examined = rows.length;

  for (const o of rows) {
    try {
      if (!isDue(o, now, leadHours)) { out.skipped += 1; continue; }
      const claim = await Offer.updateOne(
        { _id: o._id, open: true, status: o.status, reminderSentAt: null, expiresAt: { $gt: now } },
        { $set: { reminderSentAt: now } }
      );
      if (!claim || !claim.modifiedCount) { out.skipped += 1; continue; }
      const m = messageFor(o, now);
      await notify(m.userId, { type: 'offer.update', title: m.title, body: m.body, link: m.link });
      out.sent += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Offer reminder failed', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = { LEAD_HOURS, whoActs, isDue, hoursLeft, messageFor, sendOfferReminders };

// =============================================================
// END OF FILE: backend/src/services/offerReminders.js
// PROJECT: Rotavo Motors
// =============================================================