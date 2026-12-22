// =============================================================
// FILE: backend/tests/viewingReminders.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Your viewing is tomorrow" reminders:
//     - the start time is read in the marketplace time zone (UTC+3);
//     - a reminder is due only for confirmed or rescheduled viewings, once,
//       in the future, and within 24 hours;
//     - buyer and seller each get one notification, with the car, time and
//       place but no contact details;
//     - two servers cannot both send (the atomic claim), a failure on one
//       booking does not stop the others, and a reschedule clears the claim;
//     - the sweep runs the reminders and the new notification type exists.
//   Database calls are replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { startInstant, isDue, dayWord, sendReminders } = require('../src/services/viewingReminders');
const Notification = require('../src/models/Notification');
const Viewing = require('../src/models/Viewing');
const prefs = require('../src/services/notificationPrefsService');
const notifEmail = require('../src/services/notificationEmailService');

// 2026-12-22 10:00 in Nairobi = 07:00 UTC
const base = { bookingStatus: 'confirmed', date: '2026-12-22', startTime: '10:00', reminderSentAt: null };
const at = (iso) => new Date(iso);

test('the start time is read in the Nairobi time zone', () => {
  assert.equal(startInstant(base).toISOString(), '2026-12-22T07:00:00.000Z');
  assert.equal(startInstant({ date: '2026-12-22', startTime: '00:30' }).toISOString(), '2026-12-21T21:30:00.000Z');
  assert.equal(startInstant({ date: 'nope', startTime: '10:00' }), null);
  assert.equal(startInstant({ date: '2026-12-22', startTime: '25:00' }), null);
  assert.equal(startInstant(null), null);
});

test('isDue: confirmed or rescheduled, once, future, within 24 hours', () => {
  const now = at('2026-12-21T09:00:00Z'); // 22 hours before
  assert.equal(isDue(base, now), true);
  assert.equal(isDue({ ...base, bookingStatus: 'rescheduled' }, now), true);
  for (const s of ['pending-payment', 'cancelled-by-buyer', 'cancelled-by-seller', 'completed', 'no-show', 'payment-failed']) {
    assert.equal(isDue({ ...base, bookingStatus: s }, now), false, s);
  }
  assert.equal(isDue({ ...base, reminderSentAt: new Date() }, now), false, 'already sent');
  assert.equal(isDue(base, at('2026-12-21T06:59:00Z')), false, 'more than 24 hours away');
  assert.equal(isDue(base, at('2026-12-21T07:00:00Z')), true, 'exactly 24 hours');
  assert.equal(isDue(base, at('2026-12-22T07:00:00Z')), false, 'already started');
  assert.equal(isDue(base, at('2026-12-22T08:00:00Z')), false, 'in the past');
  assert.equal(isDue(null, now), false);
});

test('dayWord says today, tomorrow or the date', () => {
  assert.equal(dayWord(base, at('2026-12-22T01:00:00Z')), 'today');
  assert.equal(dayWord(base, at('2026-12-21T09:00:00Z')), 'tomorrow');
  assert.equal(dayWord({ ...base, date: '2026-12-25' }, at('2026-12-21T09:00:00Z')), '2026-12-25');
});

function world(rows, { claimFails = new Set(), notifyFails = new Set() } = {}) {
  const claims = [];
  const sent = [];
  const Model = {
    find: (q) => { Model.lastQuery = q; return { populate() { return this; }, limit: async () => rows }; },
    updateOne: async (f) => {
      claims.push(f._id);
      return { modifiedCount: claimFails.has(f._id) ? 0 : 1 };
    },
  };
  const notify = async (user, m) => {
    if (notifyFails.has(user)) throw new Error('boom');
    sent.push([user, m]);
  };
  return { Model, claims, sent, notify };
}
const viewing = (over = {}) => ({
  _id: 'w1', buyer: 'b1', seller: 's1', reference: 'VM-1', location: 'Westlands showroom',
  vehicle: { year: 2018, make: 'Toyota', model: 'Harrier' },
  buyerContact: { phone: '0712345678', email: 'x@y.co' }, ...base, ...over,
});

test('buyer and seller each get one reminder, without contact details', async () => {
  const w = world([viewing()]);
  const out = await sendReminders({ Viewing: w.Model, notify: w.notify, now: at('2026-12-21T09:00:00Z') });
  assert.deepEqual(out, { examined: 1, sent: 1, skipped: 0, failed: 0 });
  assert.equal(w.sent.length, 2);
  const [buyerMsg] = w.sent.find(([u]) => u === 'b1').slice(1);
  const [sellerMsg] = w.sent.find(([u]) => u === 's1').slice(1);
  assert.equal(buyerMsg.type, 'viewing.reminder');
  assert.equal(buyerMsg.body, 'Your viewing of the 2018 Toyota Harrier is tomorrow at 10:00, Westlands showroom. Booking VM-1.');
  assert.equal(buyerMsg.link, '/viewings');
  assert.equal(sellerMsg.body, 'A buyer is coming to see the 2018 Toyota Harrier tomorrow at 10:00. Booking VM-1.');
  assert.equal(sellerMsg.link, '/seller/viewings');
  assert.doesNotMatch(JSON.stringify(w.sent), /0712|x@y\.co/);
});

test('the query only asks for confirmed or rescheduled viewings not yet reminded', async () => {
  const w = world([]);
  await sendReminders({ Viewing: w.Model, notify: w.notify, now: at('2026-12-21T09:00:00Z') });
  assert.deepEqual(w.Model.lastQuery.bookingStatus, { $in: ['confirmed', 'rescheduled'] });
  assert.equal(w.Model.lastQuery.reminderSentAt, null);
  assert.equal(w.Model.lastQuery.date.$gte, '2026-12-21');
});

test('a viewing too far away or already reminded is skipped without a claim', async () => {
  const w = world([viewing({ date: '2026-12-30' }), viewing({ _id: 'w2', reminderSentAt: new Date() })]);
  const out = await sendReminders({ Viewing: w.Model, notify: w.notify, now: at('2026-12-21T09:00:00Z') });
  assert.equal(out.sent, 0);
  assert.equal(out.skipped, 2);
  assert.equal(w.claims.length, 0);
});

test('two servers cannot both send: a lost claim sends nothing', async () => {
  const w = world([viewing()], { claimFails: new Set(['w1']) });
  const out = await sendReminders({ Viewing: w.Model, notify: w.notify, now: at('2026-12-21T09:00:00Z') });
  assert.equal(out.sent, 0);
  assert.equal(out.skipped, 1);
  assert.equal(w.sent.length, 0);
});

test('one failing booking does not stop the others', async () => {
  const w = world([viewing({ _id: 'w1', buyer: 'bad' }), viewing({ _id: 'w2', buyer: 'b2', seller: 's2' })], { notifyFails: new Set(['bad']) });
  const out = await sendReminders({ Viewing: w.Model, notify: w.notify, now: at('2026-12-21T09:00:00Z') });
  assert.equal(out.failed, 1);
  assert.equal(out.sent, 1);
  assert.ok(w.sent.some(([u]) => u === 'b2'));
});

test('the new notification type exists everywhere it is needed, and can be muted or emailed', () => {
  assert.ok(Notification.TYPES.includes('viewing.reminder'));
  assert.ok(prefs.MUTABLE_TYPES.includes('viewing.reminder'));
  assert.ok(notifEmail.EMAILABLE_TYPES.includes('viewing.reminder'));
  assert.ok(Viewing.schema.path('reminderSentAt'));
});

test('a reschedule clears the claim, and the sweep runs the reminders', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
  assert.match(read('controllers/adminViewingController.js'), /viewing\.reminderSentAt = null;/);
  assert.match(read('services/viewingSweep.js'), /results\.reminders = await sendReminders\(/);
});

// =============================================================
// END OF FILE: backend/tests/viewingReminders.test.js
// PROJECT: Rotavo Motors
// =============================================================