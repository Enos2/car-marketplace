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
// =============================================================

'use strict';

const { startInstant } = require('./viewingReminders');

const OUTCOMES = ['completed', 'no-show'];
const RECORDABLE = ['confirmed', 'rescheduled'];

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

module.exports = { OUTCOMES, RECORDABLE, checkOutcome };

// =============================================================
// END OF FILE: backend/src/services/viewingOutcome.js
// PROJECT: Rotavo Motors
// =============================================================