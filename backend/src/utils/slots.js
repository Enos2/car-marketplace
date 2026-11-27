// =============================================================
// FILE: backend/src/utils/slots.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure helpers for viewing time slots, shared by the Viewing
//   model and the viewing service so both always agree.
//
//   Every booking reserves a set of 5-minute "slot keys"
//   (seller|date|bucket). A unique index on those keys lets the
//   database itself reject two bookings that overlap, even when
//   they start at different times or two requests race.
// =============================================================

'use strict';

const BUCKET_MINUTES = 5;

// Booking statuses that release the seller's time slot.
const INACTIVE_BOOKING_STATUSES = [
  'cancelled-by-buyer',
  'cancelled-by-seller',
  'cancelled-by-admin',
  'payment-failed',
  'payment-refunded',
];

function isActiveBookingStatus(status) {
  return !INACTIVE_BOOKING_STATUSES.includes(status);
}

/** 'HH:mm' -> minutes since midnight, or NaN when malformed. */
function timeToMinutes(hhmm) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(hhmm));
  if (!match) return NaN;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h > 23 || m > 59) return NaN;
  return h * 60 + m;
}

function minutesToTime(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Expand a seller's availability windows into slot start/end pairs. */
function generateSlotStarts(availability) {
  const starts = [];
  for (const w of availability.windows || []) {
    let cursor = timeToMinutes(w.start);
    const end = timeToMinutes(w.end);
    if (Number.isNaN(cursor) || Number.isNaN(end)) continue;
    while (cursor + availability.slotMinutes <= end) {
      starts.push({
        start: minutesToTime(cursor),
        end: minutesToTime(cursor + availability.slotMinutes),
      });
      cursor += availability.slotMinutes;
    }
  }
  return starts;
}

/** True when two half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap. */
function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  const a1 = timeToMinutes(aStart);
  const a2 = timeToMinutes(aEnd);
  const b1 = timeToMinutes(bStart);
  const b2 = timeToMinutes(bEnd);
  if ([a1, a2, b1, b2].some(Number.isNaN)) return false;
  return a1 < b2 && b1 < a2;
}

/**
 * Reservation keys for a booking: one per 5-minute bucket the
 * appointment occupies. Returns [] when the times are invalid.
 */
function slotKeysFor({ seller, date, startTime, endTime }) {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return [];

  const first = Math.floor(start / BUCKET_MINUTES) * BUCKET_MINUTES;
  const keys = [];
  for (let t = first; t < end; t += BUCKET_MINUTES) {
    keys.push(`${String(seller)}|${date}|${t}`);
  }
  return keys;
}

/**
 * Validate a list of availability windows.
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
function validateWindows(windows) {
  if (!Array.isArray(windows) || windows.length === 0) {
    return { ok: false, error: 'windows must be a non-empty array' };
  }
  const parsed = [];
  for (const w of windows) {
    const start = timeToMinutes(w && w.start);
    const end = timeToMinutes(w && w.end);
    if (Number.isNaN(start) || Number.isNaN(end)) {
      return { ok: false, error: 'Each window needs a valid start and end (HH:mm)' };
    }
    if (end <= start) {
      return { ok: false, error: 'Each window must end after it starts' };
    }
    parsed.push([start, end]);
  }
  parsed.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i][0] < parsed[i - 1][1]) {
      return { ok: false, error: 'Availability windows must not overlap' };
    }
  }
  return { ok: true };
}

module.exports = {
  BUCKET_MINUTES,
  INACTIVE_BOOKING_STATUSES,
  isActiveBookingStatus,
  timeToMinutes,
  minutesToTime,
  generateSlotStarts,
  intervalsOverlap,
  slotKeysFor,
  validateWindows,
};

// =============================================================
// END OF FILE: backend/src/utils/slots.js
// =============================================================
