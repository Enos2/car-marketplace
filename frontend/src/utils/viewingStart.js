// =============================================================
// FILE: frontend/src/utils/viewingStart.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   canRecordOutcome(viewing, now)  true when a confirmed or rescheduled viewing
//   has already started, so the seller can record "visit done" or "no-show".
//   Viewing dates and times are in the marketplace time zone (Kenya, UTC+3).
//   This only decides whether to SHOW the buttons; the server makes the real
//   decision and refuses an early or repeated outcome.
// =============================================================

const OFFSET_MINUTES = 180;
const OUTCOME_STATUSES = ['confirmed', 'rescheduled'];

export function viewingStartTime(viewing, offsetMinutes = OFFSET_MINUTES) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(viewing && viewing.date));
  const t = /^(\d{2}):(\d{2})$/.exec(String(viewing && viewing.startTime));
  if (!m || !t) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(t[1]), Number(t[2])) - offsetMinutes * 60000;
  return Number.isFinite(ms) ? ms : null;
}

export function canRecordOutcome(viewing, now = new Date()) {
  if (!viewing || !OUTCOME_STATUSES.includes(viewing.bookingStatus)) return false;
  const start = viewingStartTime(viewing);
  return start !== null && start <= now.getTime();
}

// =============================================================
// END OF FILE: frontend/src/utils/viewingStart.js
// PROJECT: Rotavo Motors
// =============================================================