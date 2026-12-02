// =============================================================
// FILE: backend/tests/adminOffers.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the administrator's offer-dispute tools: the pure rules,
//   the cancel flow (with fake models), and that the routes need an
//   administrator.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

// Capture notifications BEFORE the controller loads (it keeps a reference to notify).
const notifications = require('../src/services/notificationService');
const sent = [];
notifications.notify = (userId, payload) => { sent.push({ userId: String(userId), ...payload }); return Promise.resolve(); };

const rules = require('../src/services/offerAdminRules');
const Offer = require('../src/models/Offer');
const Vehicle = require('../src/models/Vehicle');
const audit = require('../src/services/auditService');
const ctl = require('../src/controllers/adminOfferController');
const app = require('../src/app');

const day = 86400000;

test('cleanReason needs 5 to 300 clean characters', () => {
  assert.equal(rules.cleanReason('  Deal fell through \u0007 '), 'Deal fell through');
  for (const bad of [undefined, null, 42, '', '    ', 'abcd', 'x'.repeat(301)]) {
    assert.throws(() => rules.cleanReason(bad), { status: 400 }, String(bad));
  }
  assert.throws(() => rules.cleanReason('abcd'), { code: 'REASON_REQUIRED' });
});

test('only pending, countered and accepted offers can be cancelled', () => {
  for (const s of ['pending', 'countered', 'accepted']) assert.equal(rules.cancelStatus(s), 'withdrawn');
  for (const s of ['declined', 'withdrawn', 'expired', '__proto__', undefined]) {
    assert.throws(() => rules.cancelStatus(s), { status: 409, code: 'INVALID_TRANSITION' }, String(s));
  }
});

test('attention flags: stale accepted deal and unavailable car', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const old = new Date(now.getTime() - 8 * day);
  const fresh = new Date(now.getTime() - 2 * day);
  assert.deepEqual(rules.attentionFlags({ status: 'accepted', respondedAt: old }, { status: 'reserved' }, now), ['stale_deal']);
  assert.deepEqual(rules.attentionFlags({ status: 'accepted', respondedAt: fresh }, { status: 'reserved' }, now), []);
  assert.deepEqual(rules.attentionFlags({ status: 'accepted', respondedAt: old }, { status: 'sold' }, now), ['vehicle_unavailable']);
  assert.deepEqual(rules.attentionFlags({ status: 'pending' }, { status: 'removed' }, now), ['vehicle_unavailable']);
  assert.deepEqual(rules.attentionFlags({ status: 'pending' }, null, now), ['vehicle_unavailable']);
  assert.deepEqual(rules.attentionFlags({ status: 'declined' }, { status: 'removed' }, now), []);
  assert.equal(rules.staleCutoff(now).getTime(), now.getTime() - 7 * day);
});

// ---- the cancel flow with fake models ----------------------------
function run(handler, req) {
  return new Promise((resolve, reject) => {
    const res = { json: (body) => resolve(body), status() { return this; } };
    handler(req, res, reject);
  });
}

function fakeModels({ offer, vehicleStatus = 'reserved', raceLost = false }) {
  const calls = { offerUpdate: null, vehicleUpdate: null, audit: null };
  const chain = (value) => ({ populate() { return this; }, select() { return this; }, lean: async () => value });
  const original = { oFind: Offer.findById, oUpd: Offer.findOneAndUpdate, vUpd: Vehicle.updateOne, vFind: Vehicle.findById, rec: audit.record };
  let current = offer;
  Offer.findById = () => chain(current);
  Offer.findOneAndUpdate = async (filter, update) => {
    calls.offerUpdate = { filter, update };
    if (raceLost) return null;
    current = { ...current, ...update.$set, history: [...current.history, update.$push.history] };
    return current;
  };
  Vehicle.updateOne = async (filter, update) => { calls.vehicleUpdate = { filter, update }; return { modifiedCount: 1 }; };
  Vehicle.findById = () => chain({ _id: 'v1', make: 'Toyota', model: 'Prado', year: 2018, status: vehicleStatus });
  audit.record = async (req, entry) => { calls.audit = entry; };
  return { calls, restore() { Offer.findById = original.oFind; Offer.findOneAndUpdate = original.oUpd; Vehicle.updateOne = original.vUpd; Vehicle.findById = original.vFind; audit.record = original.rec; } };
}

const baseOffer = (status) => ({ _id: 'o1', vehicle: 'v1', buyer: 'b1', seller: 's1', status, open: ['pending', 'countered'].includes(status), amount: 500000, currency: 'KES', listPrice: 600000, history: [{ by: 'buyer', action: 'offer' }], respondedAt: new Date() });

test('cancelling an accepted deal releases the car, audits, and tells both people', async () => {
  sent.length = 0;
  const m = fakeModels({ offer: baseOffer('accepted') });
  try {
    const out = await run(ctl.cancelOffer, { params: { id: 'o1' }, body: { reason: 'Buyer never paid' }, userId: 'admin1', ip: '1.1.1.1', get: () => '' });
    assert.equal(out.data.status, 'withdrawn');
    assert.equal(out.releasedReservation, true);
    assert.deepEqual(m.calls.offerUpdate.filter, { _id: 'o1', status: 'accepted' });
    assert.equal(m.calls.offerUpdate.update.$set.open, false);
    assert.deepEqual({ by: m.calls.offerUpdate.update.$push.history.by, note: m.calls.offerUpdate.update.$push.history.note }, { by: 'admin', note: 'Buyer never paid' });
    assert.deepEqual(m.calls.vehicleUpdate.filter, { _id: 'v1', status: 'reserved' });
    assert.equal(m.calls.vehicleUpdate.update.$set.status, 'published');
    assert.equal(m.calls.audit.action, 'offer.admin_cancel');
    assert.equal(m.calls.audit.metadata.from, 'accepted');
    assert.deepEqual(sent.map((n) => n.userId).sort(), ['b1', 's1']);
    assert.ok(sent.every((n) => n.type === 'offer.update' && n.body.includes('Buyer never paid')));
    assert.ok(!JSON.stringify(out).includes('email'));
  } finally { m.restore(); }
});

test('cancelling a pending offer does not touch the car', async () => {
  const m = fakeModels({ offer: baseOffer('pending'), vehicleStatus: 'published' });
  try {
    const out = await run(ctl.cancelOffer, { params: { id: 'o1' }, body: { reason: 'Abusive message' }, userId: 'admin1', get: () => '' });
    assert.equal(out.releasedReservation, false);
    assert.equal(m.calls.vehicleUpdate, null);
  } finally { m.restore(); }
});

test('finished offers, short reasons and lost races are refused', async () => {
  let m = fakeModels({ offer: baseOffer('declined') });
  try {
    await assert.rejects(() => run(ctl.cancelOffer, { params: { id: 'o1' }, body: { reason: 'Valid reason' }, userId: 'a' }), { status: 409 });
    assert.equal(m.calls.offerUpdate, null);
  } finally { m.restore(); }

  m = fakeModels({ offer: baseOffer('pending') });
  try {
    await assert.rejects(() => run(ctl.cancelOffer, { params: { id: 'o1' }, body: { reason: 'no' }, userId: 'a' }), { code: 'REASON_REQUIRED' });
    assert.equal(m.calls.offerUpdate, null);
  } finally { m.restore(); }

  m = fakeModels({ offer: baseOffer('pending'), raceLost: true });
  try {
    await assert.rejects(() => run(ctl.cancelOffer, { params: { id: 'o1' }, body: { reason: 'Valid reason' }, userId: 'a' }), { status: 409, code: 'INVALID_TRANSITION' });
    assert.equal(m.calls.vehicleUpdate, null);
  } finally { m.restore(); }
});

test('shapeForAdmin shows names only and the attention flags', () => {
  const out = ctl.shapeForAdmin({
    _id: 'o1', status: 'accepted', amount: 5, counterAmount: null, currency: 'KES', listPrice: 6, history: [],
    respondedAt: new Date(Date.now() - 9 * day), vehicle: { _id: 'v1', make: 'Toyota', model: 'Prado', year: 2018, status: 'reserved' },
    buyer: { _id: 'b1', name: 'Amina', email: 'a@x.com' }, seller: { _id: 's1', name: 'Joe' },
  });
  assert.deepEqual(out.attention, ['stale_deal']);
  assert.equal(out.vehicle.label, '2018 Toyota Prado');
  assert.deepEqual(out.buyer, { _id: 'b1', name: 'Amina' });
  assert.ok(!JSON.stringify(out).includes('a@x.com'));
});

// ---- routes ------------------------------------------------------
test('admin offer routes refuse anonymous callers', async () => {
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const id = '64b000000000000000000001';
    for (const path of ['/api/admin/offers', `/api/admin/offers/${id}`]) {
      assert.equal((await fetch(`${base}${path}`)).status, 401, path);
    }
    const res = await fetch(`${base}/api/admin/offers/${id}/cancel`, { method: 'POST', headers: { Origin: 'https://rotavo-motors.web.app', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 403); // no CSRF token
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/adminOffers.test.js
// PROJECT: Rotavo Motors
// =============================================================
