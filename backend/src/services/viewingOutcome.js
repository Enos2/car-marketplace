// =============================================================
// FILE: backend/src/services/viewingOutcome.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   After a visit, the seller records what happened:
//     "completed"  the buyer came and saw the car
//     "no-show"    the buyer did not come
//   This is what makes the "rate a seller after a completed viewing" rule work.
//   Rules (pure, no database):
//     - only a confirmed or rescheduled viewing can get an outcome;
//     - only once its start time has passed (the date and time are in the
//       marketplace time zone, see startInstant in viewingReminders.js);
//     - a recorded outcome is final (cancelled or paid-pending viewings
//       never qualify).
//   The controller applies the change with ONE conditional update, so two
//   clicks cannot both win.
//
//   sendOutcomeNudges: 12 hours after a viewing started, if the seller still has
//   not recorded the outcome, they get ONE notification ("How did the viewing
//   go?"). Only viewings that started in the last 7 days are looked at. Each
//   viewing is claimed with an atomic update first (outcomeNudgedAt), so two
//   servers cannot both send. The text has no names or contact details.
//   Called from the viewing sweep (services/viewingSweep.js).
//
//   completedMessage: the buyer's thank-you after a completed visit, with the
//   hint that they can rate the seller.
// =============================================================

'use strict';

const logger = require('../utils/logger');
const { startInstant } = require('./viewingReminders');

const OUTCOMES = ['completed', 'no-show'];
const RECORDABLE = ['confirmed', 'rescheduled'];
const NUDGE_AFTER_HOURS = 12;
const NUDGE_MAX_AGE_DAYS = 7;
const BATCH = 500;
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;

/**
 * @returns {{ ok: true } | { ok: false, code: string, message: string }}
 */
function checkOutcome(viewing, outcome, now = new Date(), offsetMinutes = 180) {
  if (!OUTCOMES.includes(outcome)) {
    return { ok: false, code: 'BAD_OUTCOME', message: 'Choose completed or no-show' };
  }
  if (!viewing || !RECORDABLE.includes(viewing.bookingStatus)) {
    return { ok: false, code: 'NOT_RECORDABLE', message: 'An outcome can only be recorded for a confirmed viewing' };
  }
  const start = startInstant(viewing, offsetMinutes);
  if (!start || start.getTime() > now.getTime()) {
    return { ok: false, code: 'TOO_EARLY', message: 'You can record the outcome once the viewing time has passed' };
  }
  return { ok: true };
}

/** True when the viewing started 12h to 7 days ago and still has no outcome. */
function needsNudge(viewing, now = new Date(), offsetMinutes = 180) {
  if (!viewing || !RECORDABLE.includes(viewing.bookingStatus) || viewing.outcomeNudgedAt) return false;
  const start = startInstant(viewing, offsetMinutes);
  if (!start) return false;
  const since = now.getTime() - start.getTime();
  return since >= NUDGE_AFTER_HOURS * HOUR_MS && since <= NUDGE_MAX_AGE_DAYS * DAY_MS;
}

function completedMessage() {
  return {
    type: 'viewing.followup',
    title: 'How was your viewing?',
    body: 'Thanks for visiting. If you met the seller, you can rate them from your viewings.',
    link: '/viewings',
  };
}

function nudgeMessage() {
  return {
    type: 'viewing.followup',
    title: 'How did the viewing go?',
    body: 'A viewing at your listing has passed. Record whether the buyer came, so they can rate you.',
    link: '/seller/viewings',
  };
}

/**
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendOutcomeNudges({ Viewing, notify, now = new Date(), offsetMinutes = 180 }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };
  const local = (d) => new Date(d.getTime() + offsetMinutes * 60000).toISOString().slice(0, 10);
  const rows = await Viewing.find({
    bookingStatus: { $in: RECORDABLE },
    outcomeNudgedAt: null,
    date: { $gte: local(new Date(now.getTime() - (NUDGE_MAX_AGE_DAYS + 1) * DAY_MS)), $lte: local(now) },
  }).select('_id seller bookingStatus date startTime outcomeNudgedAt').limit(BATCH);
  out.examined = rows.length;

  for (const v of rows) {
    try {
      if (!needsNudge(v, now, offsetMinutes)) { out.skipped += 1; continue; }
      const claim = await Viewing.updateOne(
        { _id: v._id, bookingStatus: v.bookingStatus, outcomeNudgedAt: null },
        { $set: { outcomeNudgedAt: now } }
      );
      if (!claim || !claim.modifiedCount) { out.skipped += 1; continue; }
      await notify(v.seller, nudgeMessage());
      out.sent += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Outcome nudge failed for one viewing', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = {
  OUTCOMES, RECORDABLE, NUDGE_AFTER_HOURS, checkOutcome, needsNudge, completedMessage, nudgeMessage, sendOutcomeNudges,
};

// =============================================================
// END OF FILE: backend/src/services/viewingOutcome.js
// PROJECT: Rotavo Motors
// =============================================================