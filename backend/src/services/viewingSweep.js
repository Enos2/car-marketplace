// =============================================================
// FILE: backend/src/services/viewingSweep.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Scheduled sweep of receipt review status (§A.6 rules 3–6), and the
//   "viewing tomorrow" reminders (services/viewingReminders.js), and the
//   "how did the viewing go?" nudge to sellers (services/viewingOutcome.js), and the
//   "rate your seller" reminder to buyers (services/reviewInvites.js), and the
//   "a car you saved was reserved / sold" notice to buyers (services/savedCarNotices.js).
//   Idempotent; safe to re-run.
// =============================================================

'use strict';

const Viewing = require('../models/Viewing');
const viewingStateMachine = require('./viewingStateMachine');
const env = require('../config/env');
const { sendReminders } = require('./viewingReminders');
const { sendOutcomeNudges } = require('./viewingOutcome');
const { sendReviewInvites } = require('./reviewInvites');
const { sendSavedCarNotices } = require('./savedCarNotices');
const Favorite = require('../models/Favorite');
const Vehicle = require('../models/Vehicle');
const Review = require('../models/Review');
const { notify } = require('./notificationService');

async function sweepAll({ now = new Date(), windowHours = env.VIEWING_REVIEW_WINDOW_HOURS } = {}) {
  const results = {
    pending: { examined: 0, changed: 0 },
    postponed: { examined: 0, changed: 0 },
    rescheduled: { examined: 0, changed: 0 },
    reminders: { examined: 0, sent: 0, skipped: 0, failed: 0 },
    outcomeNudges: { examined: 0, sent: 0, skipped: 0, failed: 0 },
    reviewInvites: { examined: 0, sent: 0, skipped: 0, failed: 0 },
    savedCarNotices: { examined: 0, sent: 0, skipped: 0, failed: 0 },
  };

  // ---- Pending → Postponed -----------------------------------
  {
    const cutoff = new Date(now.getTime() - windowHours * 60 * 60 * 1000);
    const candidates = await Viewing.find({
      'receipt.reviewStatus': 'pending',
      'receipt.pendingSince': { $lt: cutoff },
    });
    results.pending.examined = candidates.length;
    for (const v of candidates) {
      const r = viewingStateMachine.sweepPending(v, { windowHours, now });
      if (r.changed) {
        await v.save();
        results.pending.changed++;
      }
    }
  }

  // ---- Postponed → Pending -----------------------------------
  {
    const cutoff = new Date(now.getTime() - windowHours * 60 * 60 * 1000);
    const candidates = await Viewing.find({
      'receipt.reviewStatus': 'postponed',
      'receipt.postponedSince': { $lt: cutoff },
    });
    results.postponed.examined = candidates.length;
    for (const v of candidates) {
      const r = viewingStateMachine.sweepPostponed(v, { windowHours, now });
      if (r.changed) {
        await v.save();
        results.postponed.changed++;
      }
    }
  }

  // ---- Rescheduled → Pending ---------------------------------
  {
    const cutoff = new Date(now.getTime() - windowHours * 60 * 60 * 1000);
    const candidates = await Viewing.find({
      'receipt.reviewStatus': 'rescheduled',
      'receipt.rescheduledStatusSince': { $lt: cutoff },
    });
    results.rescheduled.examined = candidates.length;
    for (const v of candidates) {
      const r = viewingStateMachine.sweepRescheduled(v, { windowHours, now });
      if (r.changed) {
        await v.save();
        results.rescheduled.changed++;
      }
    }
  }

  // ---- "Your viewing is tomorrow" reminders --------------------
  results.reminders = await sendReminders({ Viewing, notify, now, offsetMinutes: env.VIEWING_TZ_OFFSET_MINUTES });

  // ---- "How did the viewing go?" nudges to sellers ------------
  results.outcomeNudges = await sendOutcomeNudges({ Viewing, notify, now, offsetMinutes: env.VIEWING_TZ_OFFSET_MINUTES });

  // ---- "Rate your seller" reminders to buyers ------------------
  results.reviewInvites = await sendReviewInvites({ Viewing, Review, notify, now });

  // ---- "A car you saved was reserved / sold" to buyers ---------
  results.savedCarNotices = await sendSavedCarNotices({ Vehicle, Favorite, notify, now });

  return results;
}

module.exports = { sweepAll };

// =============================================================
// END OF FILE: backend/src/services/viewingSweep.js
// =============================================================