// =============================================================
// FILE: backend/src/services/awayService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Away mode" for sellers: a seller who is travelling or busy can say
//   "I am away until <date>" with a short note. Buyers then see a notice on
//   the seller's public page so they know to expect a slower reply. Nothing
//   is blocked: listings stay up and enquiries still arrive.
//
//   Rules:
//     - The date is a calendar day (YYYY-MM-DD) in Kenya time (UTC+3); the
//       seller is away until the END of that day.
//     - It cannot be in the past or more than 90 days ahead, so an old
//       notice never lingers by mistake.
//     - The note is at most 140 characters, plain text, control characters
//       removed. An empty date clears the away notice and its note.
//     - Once the date has passed, the notice is simply no longer shown.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MAX_DAYS = 90;
const MAX_NOTE = 140;
const KENYA_OFFSET = '+03:00';
const DAY_MS = 24 * 60 * 60 * 1000;

/** End of the given YYYY-MM-DD day in Kenya time, or null when the text is not a real date. */
function endOfDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const end = new Date(`${text}T23:59:59${KENYA_OFFSET}`);
  if (Number.isNaN(end.getTime())) return null;
  // Reject impossible days such as 2026-02-31 (they roll over into March).
  const back = new Date(end.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return back === text ? end : null;
}

function cleanNote(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw ApiError.badRequest('The away note must be text');
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length > MAX_NOTE) throw ApiError.badRequest(`The away note can be at most ${MAX_NOTE} characters`);
  return text;
}

/**
 * Reads awayUntil / awayNote from a profile update.
 * @returns {{ awayUntil: Date|null, awayNote: string } | {}} fields to $set ({} when the body has neither)
 */
function parseAway(body, now = new Date()) {
  const b = body || {};
  if (b.awayUntil === undefined && b.awayNote === undefined) return {};

  if (b.awayUntil === undefined) {
    // Only the note changed: keep it simple and require the date with it.
    throw ApiError.badRequest('Choose the date you will be back');
  }
  if (b.awayUntil === null || b.awayUntil === '') return { awayUntil: null, awayNote: '' };

  const until = endOfDay(b.awayUntil);
  if (!until) throw ApiError.badRequest('The date you will be back is not valid');
  if (until.getTime() < now.getTime()) throw ApiError.badRequest('The date you will be back is in the past');
  if (until.getTime() > now.getTime() + MAX_DAYS * DAY_MS) {
    throw ApiError.badRequest(`The date you will be back can be at most ${MAX_DAYS} days ahead`);
  }
  return { awayUntil: until, awayNote: cleanNote(b.awayNote) };
}

/** What buyers may see, or null when the seller is not away (or the date has passed). */
function publicAway(profile, now = new Date()) {
  const until = profile && profile.awayUntil ? new Date(profile.awayUntil) : null;
  if (!until || Number.isNaN(until.getTime()) || until.getTime() < now.getTime()) return null;
  return {
    until: until.toISOString(),
    // The Kenya calendar day, for display without time-zone guesswork.
    untilDate: new Date(until.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10),
    note: typeof profile.awayNote === 'string' ? profile.awayNote : '',
  };
}

module.exports = { parseAway, publicAway, endOfDay, MAX_DAYS, MAX_NOTE };

// =============================================================
// END OF FILE: backend/src/services/awayService.js
// PROJECT: Rotavo Motors
// =============================================================