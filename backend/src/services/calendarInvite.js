// =============================================================
// FILE: backend/src/services/calendarInvite.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Add to calendar": turns one viewing booking into an .ics file that
//   Google Calendar, Apple Calendar and Outlook can all open.
//
//   buildViewingIcs(viewing, { role, now, offsetMinutes })  the file text
//   isCalendarable(viewing)                                  confirmed or rescheduled only
//   fileNameFor(viewing)                                     a safe download name
//
//   What goes in: the car, the start and end time (as exact UTC moments, read
//   in the marketplace time zone), the meeting place, the booking reference
//   and a reminder one hour before. What never goes in: phone numbers, email
//   addresses, names, notes, prices or payment details. The same booking
//   always gets the same UID, and a reschedule raises SEQUENCE, so calendars
//   replace the old entry instead of adding a second one.
//   Text is escaped, lines are folded at 75 bytes and end in CRLF (RFC 5545).
//   No database here; tested.
// =============================================================

'use strict';

const slots = require('../utils/slots');
const { startInstant } = require('./viewingReminders');

const CALENDARABLE = ['confirmed', 'rescheduled'];
const MAX_TEXT = 300;

function isCalendarable(viewing) {
  return !!viewing && CALENDARABLE.includes(viewing.bookingStatus);
}

/** Escape a text value (backslash, semicolon, comma, line breaks) and drop control characters. */
function escapeText(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .slice(0, MAX_TEXT * 2);
}

/** Fold a content line at 75 bytes (UTF-8), continuation lines start with one space. */
function fold(text) {
  const out = [];
  let line = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of text) {
    const size = Buffer.byteLength(ch, 'utf8');
    if (bytes + size > limit) {
      out.push(line);
      line = ' ';
      bytes = 1;
      limit = 75;
    }
    line += ch;
    bytes += size;
  }
  out.push(line);
  return out.join('\r\n');
}

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function label(vehicle) {
  const v = vehicle && typeof vehicle === 'object' ? vehicle : {};
  const text = [v.year, v.make, v.model].filter(Boolean).join(' ');
  return text || 'a car';
}

function endInstant(viewing, start, offsetMinutes) {
  const end = startInstant({ date: viewing.date, startTime: viewing.endTime }, offsetMinutes);
  if (end && end.getTime() > start.getTime()) return end;
  return new Date(start.getTime() + 3600000); // a missing or odd end time: one hour
}

/**
 * @param {object} viewing   booking (vehicle populated or not)
 * @param {{ role?: 'buyer'|'seller', now?: Date, offsetMinutes?: number, appName?: string }} [opts]
 * @returns {string|null} the .ics text, or null when the booking has no valid start time
 */
function buildViewingIcs(viewing, { role = 'buyer', now = new Date(), offsetMinutes = 180, appName = 'Rotavo Motors' } = {}) {
  if (!viewing) return null;
  const start = startInstant(viewing, offsetMinutes);
  if (!start) return null;
  const end = endInstant(viewing, start, offsetMinutes);

  const car = label(viewing.vehicle);
  const ref = String(viewing.reference || '').slice(0, 40);
  const seller = role === 'seller';
  const summary = seller ? `Viewing: buyer visit for ${car}` : `Viewing: ${car}`;
  const description = seller
    ? `A buyer is coming to see the ${car}. Booking ${ref}. Open ${appName} for the details.`
    : `Your viewing of the ${car}. Booking ${ref}. Arrive a few minutes early and keep your booking reference handy.`;
  const sequence = Array.isArray(viewing.rescheduleHistory) ? viewing.rescheduleHistory.length : 0;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeText(appName)}//Viewings//EN`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:viewing-${String(viewing._id || ref).replace(/[^A-Za-z0-9_-]/g, '')}@rotavo-motors`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escapeText(summary)}`,
    `LOCATION:${escapeText(viewing.location)}`,
    `DESCRIPTION:${escapeText(description)}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(`Viewing in one hour: ${car}`)}`,
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** A download name that cannot hold a path or a header break. */
function fileNameFor(viewing) {
  const ref = String((viewing && viewing.reference) || 'booking').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'booking';
  return `rotavo-viewing-${ref}.ics`;
}

module.exports = { buildViewingIcs, isCalendarable, fileNameFor, escapeText, fold, CALENDARABLE };

// =============================================================
// END OF FILE: backend/src/services/calendarInvite.js
// PROJECT: Rotavo Motors
// =============================================================