// =============================================================
// FILE: backend/src/services/leadService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Lead (enquiry) management rules. Pure functions, no database.
//
//   - applyLeadUpdate(lead, body, now): applies a seller's change to
//     an enquiry. The FIRST time an enquiry leaves "new", the time is
//     recorded as firstRespondedAt (it is never overwritten).
//     Changing or clearing the follow-up date also clears followUpNotifiedAt,
//     so the new date is nudged once (services/leadNudges.js).
//   - responseStats(leads): how fast a seller answers.
//   - isFollowUpDue(lead, now): a follow-up date has passed and the
//     enquiry is not closed.
//
//   Response time is measured from when the enquiry arrived to when
//   the seller first moved it out of "new". It is an indicator, not
//   proof the buyer was actually answered.
// =============================================================

'use strict';

const STATUSES = ['new', 'contacted', 'in-progress', 'closed'];
const MAX_FOLLOW_UP_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {object} lead enquiry (plain object or mongoose document)
 * @param {{status?:string, sellerNotes?:string, followUpAt?:(string|null)}} body
 * @param {Date} [now]
 * @returns {{ changed: string[] }} names of fields that were changed
 */
function applyLeadUpdate(lead, body, now = new Date()) {
  const changed = [];
  const b = body && typeof body === 'object' ? body : {};

  if (b.status !== undefined) {
    if (!STATUSES.includes(b.status)) {
      const err = new Error('Unknown status');
      err.status = 400;
      throw err;
    }
    if (b.status !== lead.status) {
      if (lead.status === 'new' && !lead.firstRespondedAt) lead.firstRespondedAt = now;
      lead.status = b.status;
      changed.push('status');
    }
    // A closed enquiry has nothing left to follow up.
    if (b.status === 'closed' && lead.followUpAt) {
      lead.followUpAt = null;
      lead.followUpNotifiedAt = null;
      changed.push('followUpAt');
    }
  }

  if (typeof b.sellerNotes === 'string') {
    lead.sellerNotes = b.sellerNotes.slice(0, 2000);
    changed.push('sellerNotes');
  }

  if (b.followUpAt !== undefined && lead.status !== 'closed') {
    if (b.followUpAt === null || b.followUpAt === '') {
      lead.followUpAt = null;
    } else {
      const d = new Date(b.followUpAt);
      const max = now.getTime() + MAX_FOLLOW_UP_DAYS * DAY_MS;
      if (Number.isNaN(d.getTime()) || d.getTime() > max) {
        const err = new Error('Follow-up date is invalid or more than a year away');
        err.status = 400;
        throw err;
      }
      lead.followUpAt = d;
    }
    lead.followUpNotifiedAt = null; // a new (or cleared) date gets its own nudge
    changed.push('followUpAt');
  }

  return { changed };
}

function isFollowUpDue(lead, now = new Date()) {
  return !!lead.followUpAt && lead.status !== 'closed' && new Date(lead.followUpAt).getTime() <= now.getTime();
}

function median(sorted) {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * @param {Array<{createdAt:Date, firstRespondedAt?:Date|null}>} leads
 * @returns {{ total:number, responded:number, medianMinutes:(number|null), within24hPercent:(number|null) }}
 */
function responseStats(leads) {
  const list = Array.isArray(leads) ? leads : [];
  const minutes = [];
  for (const l of list) {
    if (!l.firstRespondedAt || !l.createdAt) continue;
    const diff = new Date(l.firstRespondedAt).getTime() - new Date(l.createdAt).getTime();
    if (diff >= 0) minutes.push(Math.round(diff / 60000));
  }
  minutes.sort((a, b) => a - b);
  const within = minutes.filter((m) => m <= 24 * 60).length;
  return {
    total: list.length,
    responded: minutes.length,
    medianMinutes: median(minutes),
    within24hPercent: minutes.length ? Math.round((within / minutes.length) * 100) : null,
  };
}

module.exports = { STATUSES, MAX_FOLLOW_UP_DAYS, applyLeadUpdate, isFollowUpDue, responseStats };

// =============================================================
// END OF FILE: backend/src/services/leadService.js
// PROJECT: Rotavo Motors
// =============================================================