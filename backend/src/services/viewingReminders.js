// =============================================================
// FILE: backend/src/services/viewingReminders.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Your viewing is tomorrow" reminders, sent once to the buyer and once
//   to the seller when a confirmed (or rescheduled) viewing is less than
//   LEAD_HOURS away.
//
//   startInstant(v, offsetMinutes)  the moment the viewing starts (the date
//                                   and time are in the marketplace time zone).
//   isDue(v, now, ...)              confirmed or rescheduled, not reminded yet,
//                                   still in the future, and within the lead time.
//   sendReminders(...)              finds candidates, claims each one with an
//                                   atomic update (so two servers cannot both
//                                   send), then notifies buyer and seller. One
//                                   failing viewing never stops the rest.
//
//   A reschedule clears the claim (reminderSentAt) so the new time gets
//   its own reminder. The notification carries the car, the time and the
//   place; no phone numbers or contact details.
//   Models and the notify function are passed in, so it is tested without
//   a database. Called from the viewing sweep (services/viewingSweep.js).
// =============================================================

'use strict';

const logger = require('../utils/logger');
const slots = require('../utils/slots');

const LEAD_HOURS = 24;
const BATCH = 500;
const REMINDABLE = ['confirmed', 'rescheduled'];
const HOUR_MS = 3600000;

/** UTC moment a viewing starts, or null when its date/time is malformed. */
function startInstant(v, offsetMinutes = 180) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v && v.date));
  const minutes = slots.timeToMinutes(v && v.startTime);
  if (!m || Number.isNaN(minutes)) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, minutes) - offsetMinutes * 60000;
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function isDue(v, now = new Date(), { leadHours = LEAD_HOURS, offsetMinutes = 180 } = {}) {
  if (!v || !REMINDABLE.includes(v.bookingStatus) || v.reminderSentAt) return false;
  const start = startInstant(v, offsetMinutes);
  if (!start) return false;
  const ahead = start.getTime() - now.getTime();
  return ahead > 0 && ahead <= leadHours * HOUR_MS;
}

/** "today", "tomorrow" or the date, from the marketplace calendar. */
function dayWord(v, now, offsetMinutes = 180) {
  const start = startInstant(v, offsetMinutes);
  if (!start) return v.date;
  const local = (d) => new Date(d.getTime() + offsetMinutes * 60000).toISOString().slice(0, 10);
  const today = local(now);
  const tomorrow = local(new Date(now.getTime() + 24 * HOUR_MS));
  const day = local(start);
  return day === today ? 'today' : day === tomorrow ? 'tomorrow' : v.date;
}

function carTitle(vehicle) {
  const t = vehicle && [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');
  return t || 'the car';
}

/**
 * @param {object} d
 * @param {object} d.Viewing  model
 * @param {Function} d.notify (userId, { type, title, body, link }) => Promise
 * @param {Date} [d.now]
 * @param {number} [d.leadHours]
 * @param {number} [d.offsetMinutes]
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendReminders({ Viewing, notify, now = new Date(), leadHours = LEAD_HOURS, offsetMinutes = 180 }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };
  const local = (d) => new Date(d.getTime() + offsetMinutes * 60000).toISOString().slice(0, 10);
  const candidates = await Viewing.find({
    bookingStatus: { $in: REMINDABLE },
    reminderSentAt: null,
    date: { $gte: local(now), $lte: local(new Date(now.getTime() + (leadHours + 24) * HOUR_MS)) },
  })
    .populate('vehicle', 'year make model')
    .limit(BATCH);
  out.examined = candidates.length;

  for (const v of candidates) {
    try {
      if (!isDue(v, now, { leadHours, offsetMinutes })) { out.skipped += 1; continue; }
      // Claim it: only one server can flip this from null, so only one sends.
      const claimed = await Viewing.updateOne({ _id: v._id, reminderSentAt: null }, { $set: { reminderSentAt: now } });
      if (!claimed.modifiedCount) { out.skipped += 1; continue; }

      const car = carTitle(v.vehicle);
      const when = `${dayWord(v, now, offsetMinutes)} at ${v.startTime}`;
      const place = v.location ? `, ${v.location}` : '';
      await notify(v.buyer, {
        type: 'viewing.reminder',
        title: 'Viewing reminder',
        body: `Your viewing of the ${car} is ${when}${place}. Booking ${v.reference}.`,
        link: '/viewings',
      });
      await notify(v.seller, {
        type: 'viewing.reminder',
        title: 'Viewing reminder',
        body: `A buyer is coming to see the ${car} ${when}. Booking ${v.reference}.`,
        link: '/seller/viewings',
      });
      out.sent += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Viewing reminder failed for one booking', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = { LEAD_HOURS, REMINDABLE, startInstant, isDue, dayWord, sendReminders };

// =============================================================
// END OF FILE: backend/src/services/viewingReminders.js
// PROJECT: Rotavo Motors
// =============================================================