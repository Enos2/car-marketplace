// =============================================================
// FILE: backend/tests/savedCarNotices.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyers who saved a car are told once when it becomes reserved or sold:
//   recent changes only, claimed atomically, one notice per state, no private
//   details, and the sweep and the Favorite model carry the wiring.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sendSavedCarNotices, messageFor } = require('../src/services/savedCarNotices');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const NOW = new Date('2026-12-25T10:00:00Z');
const DAY = 86400000;

function fakes({ cars = { reserved: [], sold: [] }, favs = { reserved: [], sold: [] }, claimWins = true } = {}) {
  const calls = { vehicle: [], favFind: [], claims: [] };
  const Vehicle = {
    find(q) {
      calls.vehicle.push(q);
      const rows = cars[q.status] || [];
      const c = { select() { return c; }, limit() { return c; }, lean: async () => rows };
      return c;
    },
  };
  const Favorite = {
    find(q) {
      calls.favFind.push(q);
      const state = 'reservedNotifiedAt' in q ? 'reserved' : 'sold';
      const c = { select() { return c; }, limit() { return c; }, lean: async () => favs[state] };
      return c;
    },
    async updateOne(f, u) { calls.claims.push({ f, u }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
  return { Vehicle, Favorite, calls };
}

test('looks only at cars reserved or sold in the last 3 days', async () => {
  const w = fakes();
  const out = await sendSavedCarNotices({ ...w, notify: async () => {}, now: NOW });
  assert.deepEqual(out, { examined: 0, sent: 0, skipped: 0, failed: 0 });
  const [r, s] = w.calls.vehicle;
  assert.equal(r.status, 'reserved');
  assert.equal(r.reservedAt.$gte.getTime(), NOW.getTime() - 3 * DAY);
  assert.equal(r.reservedAt.$lte.getTime(), NOW.getTime());
  assert.equal(s.status, 'sold');
  assert.ok(s.soldAt.$gte instanceof Date);
});

test('tells each buyer once per state, claimed atomically, with a link to the car', async () => {
  const w = fakes({
    cars: { reserved: [{ _id: 'c1' }], sold: [{ _id: 'c2' }] },
    favs: { reserved: [{ _id: 'f1', user: 'B1', vehicle: 'c1' }], sold: [{ _id: 'f2', user: 'B2', vehicle: 'c2' }] },
  });
  const sent = [];
  const out = await sendSavedCarNotices({ ...w, notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.deepEqual(out, { examined: 2, sent: 2, skipped: 0, failed: 0 });
  assert.equal(sent[0][0], 'B1');
  assert.equal(sent[0][1].title, 'A car you saved was reserved');
  assert.equal(sent[0][1].link, '/vehicles/c1');
  assert.equal(sent[1][1].title, 'A car you saved was sold');
  assert.deepEqual(w.calls.favFind[0].vehicle, { $in: ['c1'] });
  assert.equal(w.calls.favFind[0].reservedNotifiedAt, null);
  assert.deepEqual(w.calls.claims[0].f, { _id: 'f1', reservedNotifiedAt: null });
  assert.deepEqual(w.calls.claims[0].u, { $set: { reservedNotifiedAt: NOW } });
  assert.deepEqual(w.calls.claims[1].u, { $set: { soldNotifiedAt: NOW } });
});

test('a lost claim sends nothing; a failing notify never blocks the others', async () => {
  const lost = [];
  const a = fakes({ cars: { reserved: [{ _id: 'c1' }], sold: [] }, favs: { reserved: [{ _id: 'f1', user: 'B1', vehicle: 'c1' }], sold: [] }, claimWins: false });
  const o1 = await sendSavedCarNotices({ ...a, notify: async () => lost.push(1), now: NOW });
  assert.equal(lost.length, 0);
  assert.equal(o1.skipped, 1);
  const ok = [];
  const b = fakes({
    cars: { reserved: [{ _id: 'c1' }], sold: [] },
    favs: { reserved: [{ _id: 'f1', user: 'B1', vehicle: 'c1' }, { _id: 'f2', user: 'B2', vehicle: 'c1' }], sold: [] },
  });
  const o2 = await sendSavedCarNotices({ ...b, notify: async (id) => { if (id === 'B1') throw new Error('boom'); ok.push(id); }, now: NOW });
  assert.deepEqual(ok, ['B2']);
  assert.deepEqual(o2, { examined: 2, sent: 1, skipped: 0, failed: 1 });
});

test('the text carries no seller, price or contact details, and the type can be switched off', () => {
  for (const s of ['reserved', 'sold']) {
    const m = messageFor(s, 'v1');
    assert.equal(m.type, 'alert.savedCar');
    assert.doesNotMatch(`${m.title} ${m.body}`, /@|\d{3}|KES|\$/);
  }
});

test('wiring: Favorite fields and the sweep', () => {
  const f = read('src/models/Favorite.js');
  assert.match(f, /reservedNotifiedAt:\s*\{ type: Date, default: null \}/);
  assert.match(f, /soldNotifiedAt:\s*\{ type: Date, default: null \}/);
  assert.match(read('src/services/viewingSweep.js'), /sendSavedCarNotices\(\{ Vehicle, Favorite, notify, now \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/savedCarNotices.test.js
// PROJECT: Rotavo Motors
// =============================================================