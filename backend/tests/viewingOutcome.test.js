// =============================================================
// FILE: backend/tests/viewingOutcome.test.js
// PROJECT: Rotavo Motors
// =============================================================
'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { checkOutcome, OUTCOMES, RECORDABLE } = require('../src/services/viewingOutcome');
const Viewing = require('../src/models/Viewing');
const ctrl = require('../src/controllers/sellerViewingController');
const env = require('../src/config/env');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
// 2026-12-23 10:00 Nairobi = 07:00 UTC
const NOW = new Date('2026-12-23T07:00:00Z');
const v = (over = {}) => ({ bookingStatus: 'confirmed', date: '2026-12-23', startTime: '09:00', ...over });

test('outcomes and recordable statuses', () => {
  assert.deepEqual(OUTCOMES, ['completed', 'no-show']);
  assert.deepEqual(RECORDABLE, ['confirmed', 'rescheduled']);
});

test('a confirmed viewing whose time passed can be recorded', () => {
  assert.equal(checkOutcome(v(), 'completed', NOW, 180).ok, true);
  assert.equal(checkOutcome(v({ bookingStatus: 'rescheduled' }), 'no-show', NOW, 180).ok, true);
});

test('too early: start time still ahead (time zone aware)', () => {
  const r = checkOutcome(v({ startTime: '10:30' }), 'completed', NOW, 180);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TOO_EARLY');
  // 09:00 in UTC+3 is 06:00Z, so it has passed; the same clock time in UTC would not have
  assert.equal(checkOutcome(v({ startTime: '09:00' }), 'completed', NOW, 180).ok, true);
  assert.equal(checkOutcome(v({ startTime: '09:00' }), 'completed', NOW, 0).code, 'TOO_EARLY');
});

test('other statuses are refused, outcomes are final', () => {
  for (const s of ['pending-payment', 'completed', 'no-show', 'cancelled-by-buyer', 'cancelled-by-seller', 'payment-failed']) {
    assert.equal(checkOutcome(v({ bookingStatus: s }), 'completed', NOW, 180).code, 'NOT_RECORDABLE', s);
  }
  assert.equal(checkOutcome(null, 'completed', NOW).code, 'NOT_RECORDABLE');
});

test('unknown outcome and malformed time are refused', () => {
  assert.equal(checkOutcome(v(), 'cancelled', NOW).code, 'BAD_OUTCOME');
  assert.equal(checkOutcome(v(), undefined, NOW).code, 'BAD_OUTCOME');
  assert.equal(checkOutcome(v({ date: 'soon' }), 'completed', NOW).code, 'TOO_EARLY');
});

function run(handler, req) {
  return new Promise((resolve) => {
    const res = { json: (b) => resolve({ body: b }) };
    handler(req, res, (err) => resolve({ err }));
  });
}

function withStubs({ doc, modified = 1 }, fn) {
  const origFind = Viewing.findById;
  const origUpdate = Viewing.updateOne;
  const calls = [];
  Viewing.findById = () => ({ select: () => ({ lean: async () => doc }) });
  Viewing.updateOne = async (f, u) => { calls.push({ f, u }); return { modifiedCount: modified }; };
  return fn(calls).finally(() => { Viewing.findById = origFind; Viewing.updateOne = origUpdate; });
}

const past = () => {
  const d = new Date(Date.now() - 3 * 86400000);
  const date = d.toISOString().slice(0, 10);
  return { _id: '64b000000000000000000001', seller: 'S1', bookingStatus: 'confirmed', date, startTime: '09:00' };
};

test('controller: seller records an outcome with a guarded update', async () => {
  await withStubs({ doc: past() }, async (calls) => {
    const out = await run(ctrl.recordOutcome, { params: { id: '64b000000000000000000001' }, body: { outcome: 'completed' }, userId: 'S1' });
    assert.deepEqual(out.body.data.bookingStatus, 'completed');
    assert.equal(calls[0].f.bookingStatus, 'confirmed');
    assert.equal(calls[0].f.seller, 'S1');
    assert.equal(calls[0].u.$set.bookingStatus, 'completed');
    assert.ok(calls[0].u.$set.outcomeRecordedAt instanceof Date);
  });
});

test('controller: someone else\'s viewing is refused, nothing written', async () => {
  await withStubs({ doc: past() }, async (calls) => {
    const out = await run(ctrl.recordOutcome, { params: { id: '64b000000000000000000001' }, body: { outcome: 'completed' }, userId: 'OTHER' });
    assert.equal(out.err.status, 403);
    assert.equal(calls.length, 0);
  });
});

test('controller: too early and lost race are conflicts', async () => {
  const future = { ...past(), date: '2999-01-01' };
  await withStubs({ doc: future }, async (calls) => {
    const out = await run(ctrl.recordOutcome, { params: { id: '64b000000000000000000001' }, body: { outcome: 'no-show' }, userId: 'S1' });
    assert.equal(out.err.status, 409);
    assert.equal(out.err.code, 'TOO_EARLY');
    assert.equal(calls.length, 0);
  });
  await withStubs({ doc: past(), modified: 0 }, async () => {
    const out = await run(ctrl.recordOutcome, { params: { id: '64b000000000000000000001' }, body: { outcome: 'completed' }, userId: 'S1' });
    assert.equal(out.err.status, 409);
  });
  assert.ok(Number.isFinite(env.VIEWING_TZ_OFFSET_MINUTES));
});

test('controller: unknown viewing is 404', async () => {
  await withStubs({ doc: null }, async () => {
    const out = await run(ctrl.recordOutcome, { params: { id: '64b000000000000000000001' }, body: { outcome: 'completed' }, userId: 'S1' });
    assert.equal(out.err.status, 404);
  });
});

test('route is wired behind the seller guard with validation', () => {
  const r = read('src/routes/sellerViewingRoutes.js');
  assert.match(r, /router\.use\(requireAuth, requireRole\('seller', 'admin'\)\)/);
  assert.match(r, /post\('\/viewings\/:id\/outcome', outcomeRules, validate, recordOutcome\)/);
  assert.match(read('src/validators/viewingOutcomeValidators.js'), /isIn\(\['completed', 'no-show'\]\)/);
});

// =============================================================
// END OF FILE: backend/tests/viewingOutcome.test.js
// PROJECT: Rotavo Motors
// =============================================================