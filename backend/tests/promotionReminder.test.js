// =============================================================
// FILE: backend/tests/promotionReminder.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the "your promotion ends soon" notice: sent once for a
//   promotion ending within a day, not for promotions further away or
//   already noticed, never twice when two sweeps race, again for a
//   promotion that was restarted, and a failing notifier is harmless.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { remindEndingPromotions } = require('../src/services/promotionSweep');

const hour = 3600000;
const now = new Date('2026-12-05T10:00:00Z');

function fakeModel(rows, { matchOnUpdate = true } = {}) {
  const updates = [];
  let seenFilter = null;
  return {
    updates,
    get seenFilter() { return seenFilter; },
    find: (f) => {
      seenFilter = f;
      return { select() { return this; }, limit() { return this; }, lean: async () => rows };
    },
    updateOne: async (filter, u) => { updates.push({ filter, u }); return { modifiedCount: matchOnUpdate ? 1 : 0 }; },
  };
}

const row = (over = {}) => ({
  _id: 'v1', seller: 's1', year: 2018, make: 'Toyota', model: 'Prado',
  promotedAt: new Date(now - 6 * 24 * hour), promotedUntil: new Date(now.getTime() + 5 * hour), promoReminderSentAt: null, ...over,
});

test('reminder: looks only at live promotions ending within a day, and tells the seller once', async () => {
  const m = fakeModel([row()]);
  const sent = [];
  const out = await remindEndingPromotions({ Vehicle: m, notify: async (u, p) => { sent.push({ u, p }); }, now });
  assert.equal(m.seenFilter.status, 'published');
  assert.equal(+m.seenFilter.promotedUntil.$lte, now.getTime() + 24 * hour);
  assert.deepEqual(out, { examined: 1, reminded: 1 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].u, 's1');
  assert.match(sent[0].p.body, /2018 Toyota Prado/);
  assert.match(sent[0].p.body, /5 hours/);
  assert.equal(+m.updates[0].u.$set.promoReminderSentAt, +now);
});

test('reminder: already told for this promotion run is skipped', async () => {
  const m = fakeModel([row({ promoReminderSentAt: new Date(now - hour) })]);
  const sent = [];
  const out = await remindEndingPromotions({ Vehicle: m, notify: async () => { sent.push(1); }, now });
  assert.equal(out.reminded, 0);
  assert.equal(sent.length, 0);
  assert.equal(m.updates.length, 0);
});

test('reminder: a notice from an older promotion run does not block a restarted one', async () => {
  const m = fakeModel([row({ promoReminderSentAt: new Date(now - 30 * 24 * hour) })]);
  const sent = [];
  const out = await remindEndingPromotions({ Vehicle: m, notify: async () => { sent.push(1); }, now });
  assert.equal(out.reminded, 1);
  assert.equal(sent.length, 1);
});

test('reminder: losing the race to another server sends nothing; the update is conditional', async () => {
  const m = fakeModel([row()], { matchOnUpdate: false });
  const sent = [];
  const out = await remindEndingPromotions({ Vehicle: m, notify: async () => { sent.push(1); }, now });
  assert.equal(out.reminded, 0);
  assert.equal(sent.length, 0);
  const f = m.updates[0].filter;
  assert.ok(f.promotedAt && f.promotedUntil && Array.isArray(f.$or));
});

test('reminder: a failing notifier does not break the sweep', async () => {
  const m = fakeModel([row(), row({ _id: 'v2' })]);
  const out = await remindEndingPromotions({
    Vehicle: m,
    notify: (u) => (u === 's1' ? Promise.reject(new Error('down')) : Promise.resolve()),
    now,
  });
  assert.equal(out.reminded, 2);
});

// =============================================================
// END OF FILE: backend/tests/promotionReminder.test.js
// PROJECT: Rotavo Motors
// =============================================================
