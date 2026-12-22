// =============================================================
// FILE: backend/tests/calendarInvite.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Add to calendar" for a viewing:
//     - the file is a valid calendar entry with exact UTC start and end
//       (the booking is read in the Nairobi time zone);
//     - only confirmed or rescheduled bookings can be downloaded;
//     - no phone, email, name or note is ever put in the file, and text is
//       escaped so a car or place name cannot inject extra calendar lines;
//     - the same booking keeps its UID and a reschedule raises SEQUENCE;
//     - the route is signed-in only, and only the buyer or the seller of the
//       booking gets the file (anyone else gets 403).
//   Database calls are replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { buildViewingIcs, isCalendarable, fileNameFor, escapeText, fold } = require('../src/services/calendarInvite');
const Viewing = require('../src/models/Viewing');
const { getViewingCalendar } = require('../src/controllers/viewingController');

const NOW = new Date('2026-12-21T09:00:00Z');
const viewing = (over = {}) => ({
  _id: '64b000000000000000000001', buyer: 'b1', seller: 's1', reference: 'VM-2026-0001',
  bookingStatus: 'confirmed', date: '2026-12-22', startTime: '10:00', endTime: '10:30', location: 'Westlands showroom, Nairobi',
  vehicle: { year: 2018, make: 'Toyota', model: 'Harrier' },
  buyerContact: { name: 'Amina', phone: '0712345678', email: 'amina@x.co' }, note: 'secret note', adminNote: 'internal',
  rescheduleHistory: [], ...over,
});

const lines = (ics) => ics.split('\r\n');

test('the file is a calendar entry with exact UTC times and a one-hour reminder', () => {
  const ics = buildViewingIcs(viewing(), { now: NOW });
  const l = lines(ics);
  assert.equal(l[0], 'BEGIN:VCALENDAR');
  assert.equal(l[l.length - 2], 'END:VCALENDAR');
  assert.equal(l[l.length - 1], '', 'ends in CRLF');
  assert.ok(l.includes('DTSTART:20261222T070000Z'), '10:00 Nairobi is 07:00 UTC');
  assert.ok(l.includes('DTEND:20261222T073000Z'));
  assert.ok(l.includes('DTSTAMP:20261221T090000Z'));
  assert.ok(l.includes('SUMMARY:Viewing: 2018 Toyota Harrier'));
  assert.ok(l.includes('LOCATION:Westlands showroom\\, Nairobi'));
  assert.ok(l.includes('TRIGGER:-PT1H'));
  assert.ok(l.includes('UID:viewing-64b000000000000000000001@rotavo-motors'));
  assert.ok(l.includes('SEQUENCE:0'));
  assert.ok(!ics.includes('\n') || ics.split('\n').every((x, i, a) => i === a.length - 1 || x.endsWith('\r')), 'every line break is CRLF');
});

test('a bad or missing end time becomes one hour; a bad start gives no file', () => {
  assert.ok(lines(buildViewingIcs(viewing({ endTime: 'nope' }), { now: NOW })).includes('DTEND:20261222T080000Z'));
  assert.ok(lines(buildViewingIcs(viewing({ endTime: '09:00' }), { now: NOW })).includes('DTEND:20261222T080000Z'), 'end before start');
  assert.equal(buildViewingIcs(viewing({ date: 'nope' }), { now: NOW }), null);
  assert.equal(buildViewingIcs(null), null);
});

test('no contact details, notes or names are inside, for the buyer or the seller', () => {
  for (const role of ['buyer', 'seller']) {
    const ics = buildViewingIcs(viewing(), { role, now: NOW });
    assert.doesNotMatch(ics, /0712|amina|secret note|internal/i, role);
  }
  assert.match(buildViewingIcs(viewing(), { role: 'seller', now: NOW }), /SUMMARY:Viewing: buyer visit for 2018 Toyota Harrier/);
});

test('text is escaped, so a place name cannot add calendar lines', () => {
  const ics = buildViewingIcs(viewing({ location: 'Yard A\r\nATTENDEE:mailto:evil@x.co;\\x' }), { now: NOW });
  assert.ok(!lines(ics).some((x) => x.startsWith('ATTENDEE')), 'no injected line');
  assert.match(ics, /LOCATION:Yard A\\nATTENDEE:mailto:evil@x\.co\\;\\\\x/);
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('long lines are folded at 75 bytes, even with multi-byte letters', () => {
  const ics = buildViewingIcs(viewing({ location: 'Ünïcödé '.repeat(30) }), { now: NOW });
  for (const l of lines(ics)) assert.ok(Buffer.byteLength(l, 'utf8') <= 75, l);
  assert.ok(lines(ics).some((l) => l.startsWith(' ')), 'folded');
  assert.equal(fold('x'.repeat(80)).split('\r\n').length, 2);
});

test('a reschedule keeps the UID and raises SEQUENCE', () => {
  const a = lines(buildViewingIcs(viewing(), { now: NOW }));
  const b = lines(buildViewingIcs(viewing({ bookingStatus: 'rescheduled', rescheduleHistory: [{}, {}] }), { now: NOW }));
  assert.equal(a.find((x) => x.startsWith('UID:')), b.find((x) => x.startsWith('UID:')));
  assert.ok(b.includes('SEQUENCE:2'));
});

test('only confirmed or rescheduled bookings can be downloaded', () => {
  assert.equal(isCalendarable(viewing()), true);
  assert.equal(isCalendarable(viewing({ bookingStatus: 'rescheduled' })), true);
  for (const s of ['pending-payment', 'completed', 'cancelled-by-buyer', 'cancelled-by-seller', 'cancelled-by-admin', 'no-show', 'payment-failed', 'payment-refunded']) {
    assert.equal(isCalendarable(viewing({ bookingStatus: s })), false, s);
  }
  assert.equal(isCalendarable(null), false);
});

test('the download name cannot hold a path or a header break', () => {
  assert.equal(fileNameFor(viewing()), 'rotavo-viewing-VM-2026-0001.ics');
  assert.equal(fileNameFor({ reference: '../../x"\r\nSet-Cookie: a' }), 'rotavo-viewing-xSet-Cookiea.ics');
  assert.equal(fileNameFor({}), 'rotavo-viewing-booking.ics');
});

// ---- controller ------------------------------------------------
function call(req) {
  return new Promise((resolve) => {
    const headers = {};
    getViewingCalendar(req, { set: (h) => Object.assign(headers, h), send: (body) => resolve({ body, headers }) }, (err) => resolve({ err }));
  });
}
function withViewing(row, fn) {
  const old = Viewing.findById;
  Viewing.findById = () => ({ populate: () => ({ lean: async () => row }) });
  return fn().finally(() => { Viewing.findById = old; });
}
const ID = '64b000000000000000000001';

test('the buyer and the seller get the file; anyone else gets 403', async () => {
  await withViewing(viewing(), async () => {
    const buyer = await call({ userId: 'b1', params: { id: ID } });
    assert.match(buyer.headers['Content-Type'], /^text\/calendar/);
    assert.match(buyer.headers['Content-Disposition'], /attachment; filename="rotavo-viewing-VM-2026-0001\.ics"/);
    assert.equal(buyer.headers['Cache-Control'], 'no-store');
    assert.match(buyer.body, /SUMMARY:Viewing: 2018 Toyota Harrier/);
    const seller = await call({ userId: 's1', params: { id: ID } });
    assert.match(seller.body, /buyer visit/);
    assert.equal((await call({ userId: 'stranger', params: { id: ID } })).err.status, 403);
  });
});

test('missing booking is 404, a bad id is 400, a cancelled booking is 409', async () => {
  await withViewing(null, async () => {
    assert.equal((await call({ userId: 'b1', params: { id: ID } })).err.status, 404);
  });
  assert.equal((await call({ userId: 'b1', params: { id: 'nope' } })).err.status, 400);
  await withViewing(viewing({ bookingStatus: 'cancelled-by-buyer' }), async () => {
    const out = await call({ userId: 'b1', params: { id: ID } });
    assert.equal(out.err.status, 409);
    assert.equal(out.err.code, 'NOT_CALENDARABLE');
  });
});

test('the route is behind sign-in and validated', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'viewingRoutes.js'), 'utf8');
  assert.match(src, /router\.use\(requireAuth\);/);
  assert.match(src, /router\.get\('\/:id\/calendar\.ics', viewingIdRule, validate, getViewingCalendar\)/);
});

// =============================================================
// END OF FILE: backend/tests/calendarInvite.test.js
// PROJECT: Rotavo Motors
// =============================================================