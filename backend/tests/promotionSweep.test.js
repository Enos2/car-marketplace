// =============================================================
// FILE: backend/tests/promotionSweep.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the promotion clean-up job and the admin promotions list:
//   ended promotions are cleared once, the seller is told only for live
//   listings, a restarted promotion is never cleared by an old sweep, and
//   the admin list shows only running promotions without any contact data.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { sweepPromotions } = require('../src/services/promotionSweep');
const Vehicle = require('../src/models/Vehicle');
const admin = require('../src/controllers/adminPromotionController');
const app = require('../src/app');

const day = 86400000;
const now = new Date('2026-12-03T10:00:00Z');

function fakeModel(rows, { matchOnUpdate = true } = {}) {
  const updates = [];
  return {
    updates,
    find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => rows }),
    updateOne: async (filter, u) => { updates.push({ filter, u }); return { modifiedCount: matchOnUpdate ? 1 : 0 }; },
  };
}

test('sweep clears ended promotions and tells the seller of live listings only', async () => {
  const ended = new Date(now - day);
  const rows = [
    { _id: 'a', seller: 's1', status: 'published', year: 2018, make: 'Toyota', model: 'Prado', promotedUntil: ended, promotedAt: new Date(now - 8 * day) },
    { _id: 'b', seller: 's2', status: 'sold', year: 2017, make: 'Mazda', model: 'Demio', promotedUntil: ended, promotedAt: new Date(now - 8 * day) },
  ];
  const model = fakeModel(rows);
  const sent = [];
  const out = await sweepPromotions({ Vehicle: model, notify: (u, p) => { sent.push({ u, ...p }); return Promise.resolve(); }, now });
  assert.deepEqual(out, { examined: 2, cleared: 2, notified: 1 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].u, 's1');
  assert.match(sent[0].body, /2018 Toyota Prado/);
  assert.deepEqual(model.updates[0].u.$set, { promotedUntil: null, promotedAt: null });
});

test('sweep only clears the same promotion it saw (a restart is safe)', async () => {
  const until = new Date(now - day);
  const at = new Date(now - 8 * day);
  const model = fakeModel([{ _id: 'a', seller: 's1', status: 'published', promotedUntil: until, promotedAt: at }]);
  await sweepPromotions({ Vehicle: model, notify: async () => {}, now });
  assert.equal(model.updates[0].filter.promotedUntil, until);
  assert.equal(model.updates[0].filter.promotedAt, at);
});

test('sweep: a lost race clears and notifies nobody; empty run is fine', async () => {
  const lost = fakeModel([{ _id: 'a', seller: 's1', status: 'published', promotedUntil: now, promotedAt: now }], { matchOnUpdate: false });
  const sent = [];
  const out = await sweepPromotions({ Vehicle: lost, notify: async (u) => { sent.push(u); }, now });
  assert.deepEqual(out, { examined: 1, cleared: 0, notified: 0 });
  assert.equal(sent.length, 0);
  assert.deepEqual(await sweepPromotions({ Vehicle: fakeModel([]), notify: async () => {}, now }), { examined: 0, cleared: 0, notified: 0 });
});

test('admin list: shape hides contact data and counts whole days left', () => {
  const v = { _id: 'v', year: 2018, make: 'Toyota', model: 'Prado', status: 'published', priceAmount: 1, priceCurrency: 'KES', promotedAt: now, promotedUntil: new Date(now.getTime() + 2.2 * day), seller: { _id: 's', name: 'Demo Motors', email: 'x@y.z', phone: '0700' } };
  const out = admin._internal.shape(v, now);
  assert.equal(out.daysLeft, 3);
  assert.deepEqual(out.seller, { _id: 's', name: 'Demo Motors' });
  assert.equal(JSON.stringify(out).includes('x@y.z'), false);
  assert.equal(admin._internal.daysLeft(new Date(now - day), now), 0);
});

test('admin list: only running promotions, marks which ones hold a top place', async () => {
  const seen = [];
  const orig = { find: Vehicle.find, countDocuments: Vehicle.countDocuments };
  const mk = (id) => ({ _id: id, year: 2018, make: 'T', model: 'P', status: 'published', promotedAt: now, promotedUntil: new Date(now.getTime() + day), seller: { _id: 's', name: 'N' } });
  Vehicle.find = (filter) => {
    seen.push(filter);
    const rows = seen.length === 1 ? [mk('a'), mk('b')] : [{ _id: 'b' }];
    const c = { sort() { return c; }, skip() { return c; }, limit() { return c; }, populate() { return c; }, select() { return c; }, lean: async () => rows };
    return c;
  };
  Vehicle.countDocuments = async () => 2;
  try {
    const body = await new Promise((resolve, reject) => admin.listPromotions({ query: {} }, { json: resolve }, reject));
    assert.equal(seen[0].status, 'published');
    assert.ok(seen[0].promotedUntil.$gt instanceof Date);
    assert.deepEqual(body.data.map((d) => [d._id, d.inTopSlots]), [['a', false], ['b', true]]);
    assert.equal(body.pagination.total, 2);
    assert.equal(body.slots, 3);
  } finally { Vehicle.find = orig.find; Vehicle.countDocuments = orig.countDocuments; }
});

test('admin promotions route needs a sign-in', async () => {
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/promotions`);
    assert.equal(res.status, 401);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

// =============================================================
// END OF FILE: backend/tests/promotionSweep.test.js
// PROJECT: Rotavo Motors
// =============================================================
