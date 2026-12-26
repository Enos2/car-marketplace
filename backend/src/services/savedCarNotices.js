// =============================================================
// FILE: backend/src/services/savedCarNotices.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells a buyer ONCE when a car they saved (a favourite) becomes
//   "reserved" or "sold", so they do not find out by opening a dead listing.
//   The notice has its own type (alert.savedCar), so the buyer can switch it
//   off in the notification settings.
//
//   Which cars: reserved (reservedAt) or sold (soldAt) within the last 3 days.
//   Which buyers: those who saved the car and have not been told yet for that
//   state (Favorite.reservedNotifiedAt / soldNotifiedAt).
//   Each favourite is claimed with an atomic update first, so two servers can
//   not both send; a car that is reserved and later sold gives two notices at
//   most (one per state). If the seller puts a car back on sale, nothing is
//   sent, and a later reservation does not repeat the notice.
//   The text names the state only: no car details beyond the link, no seller,
//   no price, no contact details. Called from the viewing sweep.
// =============================================================

'use strict';

const logger = require('../utils/logger');

const WINDOW_DAYS = 3;
const MAX_CARS = 500;
const MAX_FAVORITES = 2000;
const DAY_MS = 86400000;

const STATES = {
  reserved: {
    status: 'reserved',
    at: 'reservedAt',
    flag: 'reservedNotifiedAt',
    title: 'A car you saved was reserved',
    body: 'Another buyer has reserved a car on your saved list. It may still come back on sale, so keep it saved.',
  },
  sold: {
    status: 'sold',
    at: 'soldAt',
    flag: 'soldNotifiedAt',
    title: 'A car you saved was sold',
    body: 'A car on your saved list has been sold. Have a look at similar cars.',
  },
};

function messageFor(state, vehicleId) {
  const s = STATES[state];
  return { type: 'alert.savedCar', title: s.title, body: s.body, link: `/vehicles/${vehicleId}` };
}

/**
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendSavedCarNotices({ Vehicle, Favorite, notify, now = new Date() }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);

  for (const state of Object.keys(STATES)) {
    const s = STATES[state];
    const cars = await Vehicle.find({ status: s.status, [s.at]: { $gte: since, $lte: now } })
      .select('_id').limit(MAX_CARS).lean();
    if (!cars || !cars.length) continue;

    const favs = await Favorite.find({ vehicle: { $in: cars.map((c) => c._id) }, [s.flag]: null })
      .select('_id user vehicle').limit(MAX_FAVORITES).lean();
    out.examined += (favs || []).length;

    for (const f of favs || []) {
      try {
        const claim = await Favorite.updateOne({ _id: f._id, [s.flag]: null }, { $set: { [s.flag]: now } });
        if (!claim || !claim.modifiedCount) { out.skipped += 1; continue; }
        await notify(f.user, messageFor(state, f.vehicle));
        out.sent += 1;
      } catch (err) {
        out.failed += 1;
        logger.warn('Saved-car notice failed for one favourite', { reason: err && err.message });
      }
    }
  }
  return out;
}

module.exports = { WINDOW_DAYS, STATES, messageFor, sendSavedCarNotices };

// =============================================================
// END OF FILE: backend/src/services/savedCarNotices.js
// PROJECT: Rotavo Motors
// =============================================================