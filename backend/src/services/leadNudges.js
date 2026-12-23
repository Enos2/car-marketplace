// =============================================================
// FILE: backend/src/services/leadNudges.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Two gentle nudges to sellers about their enquiries, each sent ONCE per
//   enquiry and grouped so a seller gets one notification, not one per enquiry:
//
//     unanswered   an enquiry still "new" with no first response for 24 hours
//                  (only enquiries up to 7 days old; older ones are left alone)
//     follow-up    a follow-up date the seller set has arrived (only dates up
//                  to 14 days in the past, so old data never causes a flood)
//
//   Each enquiry is claimed with an atomic update first (nudgedAt for the first
//   kind, followUpNotifiedAt for the second), so two servers cannot both send.
//   Changing or clearing a follow-up date clears followUpNotifiedAt
//   (services/leadService.js), so a new date gets its own nudge.
//   The notification says how many, never who wrote or what they said.
//   Models and notify are passed in, so it is tested without a database.
//   Called from jobs/offerExpiryCron.js.
// =============================================================

'use strict';

const logger = require('../utils/logger');

const UNANSWERED_AFTER_HOURS = 24;
const UNANSWERED_MAX_AGE_DAYS = 7;
const FOLLOW_UP_MAX_LATE_DAYS = 14;
const BATCH = 1000;
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;

/** Counts per seller id. */
function groupBySeller(rows) {
  const counts = new Map();
  for (const r of rows) {
    const id = String(r.seller);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

function unansweredMessage(n) {
  return {
    title: 'Enquiries are waiting for you',
    body: n === 1
      ? 'An enquiry has waited over a day for a reply. Quick replies help cars sell.'
      : `${n} enquiries have waited over a day for a reply. Quick replies help cars sell.`,
    link: '/seller/inquiries',
  };
}

function followUpMessage(n) {
  return {
    title: 'Follow-ups are due',
    body: n === 1
      ? 'A follow-up you set on an enquiry is due today.'
      : `${n} follow-ups you set on enquiries are due.`,
    link: '/seller/inquiries',
  };
}

async function claimAndNotify({ rows, claimFilter, claimSet, message, notify, out }) {
  const claimed = [];
  for (const r of rows) {
    try {
      const res = await claimFilter(r) && await claimSet(r);
      if (res && res.modifiedCount) claimed.push(r);
      else out.skipped += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Lead nudge claim failed', { reason: err && err.message });
    }
  }
  out.nudged = claimed.length;
  for (const [sellerId, n] of groupBySeller(claimed)) {
    try {
      const m = message(n);
      await notify(sellerId, { type: 'enquiry.new', title: m.title, body: m.body, link: m.link });
      out.sellers += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Lead nudge notify failed', { reason: err && err.message });
    }
  }
}

async function nudgeUnanswered({ Inquiry, notify, now = new Date() }) {
  const out = { examined: 0, nudged: 0, sellers: 0, skipped: 0, failed: 0 };
  const rows = await Inquiry.find({
    status: 'new',
    firstRespondedAt: null,
    nudgedAt: null,
    createdAt: { $lte: new Date(now.getTime() - UNANSWERED_AFTER_HOURS * HOUR_MS), $gte: new Date(now.getTime() - UNANSWERED_MAX_AGE_DAYS * DAY_MS) },
  }).select('_id seller').limit(BATCH).lean();
  out.examined = rows.length;
  await claimAndNotify({
    rows,
    claimFilter: () => true,
    claimSet: (r) => Inquiry.updateOne({ _id: r._id, status: 'new', firstRespondedAt: null, nudgedAt: null }, { $set: { nudgedAt: now } }),
    message: unansweredMessage,
    notify,
    out,
  });
  return out;
}

async function nudgeFollowUps({ Inquiry, notify, now = new Date() }) {
  const out = { examined: 0, nudged: 0, sellers: 0, skipped: 0, failed: 0 };
  const rows = await Inquiry.find({
    status: { $ne: 'closed' },
    followUpNotifiedAt: null,
    followUpAt: { $lte: now, $gte: new Date(now.getTime() - FOLLOW_UP_MAX_LATE_DAYS * DAY_MS) },
  }).select('_id seller followUpAt').limit(BATCH).lean();
  out.examined = rows.length;
  await claimAndNotify({
    rows,
    claimFilter: () => true,
    // The date must still be the one we read, so a seller who just moved it is not nudged for the old date.
    claimSet: (r) => Inquiry.updateOne(
      { _id: r._id, status: { $ne: 'closed' }, followUpAt: r.followUpAt, followUpNotifiedAt: null },
      { $set: { followUpNotifiedAt: now } }
    ),
    message: followUpMessage,
    notify,
    out,
  });
  return out;
}

/** @returns {Promise<{ unanswered: object, followUps: object }>} */
async function sendLeadNudges({ Inquiry, notify, now = new Date() }) {
  const unanswered = await nudgeUnanswered({ Inquiry, notify, now });
  const followUps = await nudgeFollowUps({ Inquiry, notify, now });
  return { unanswered, followUps };
}

module.exports = {
  UNANSWERED_AFTER_HOURS, UNANSWERED_MAX_AGE_DAYS, FOLLOW_UP_MAX_LATE_DAYS,
  groupBySeller, unansweredMessage, followUpMessage, nudgeUnanswered, nudgeFollowUps, sendLeadNudges,
};

// =============================================================
// END OF FILE: backend/src/services/leadNudges.js
// PROJECT: Rotavo Motors
// =============================================================