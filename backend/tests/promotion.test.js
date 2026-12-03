// =============================================================
// FILE: backend/tests/promotion.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for promoted listings: the pure rules and page splitting, the
//   search (promoted first, no repeats across pages), starting a promotion
//   (limit, rollback, races), stopping it, and sign-in rules.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const notifications = require('../src/services/notificationService');
const sent = [];
notifications.notify = (userId, payload) => { sent.push({ userId: String(userId), ...payload }); return Promise.resolve(); };

const promo = require('../src/services/promotionRules');
const Vehicle = require('../src/models/Vehicle');
const audit = require('../src/services/auditService');
const env = require('../src/config/env');
const ctl = require('../src/controllers/vehicleController');
const app = require('../src/app');

const day = 86400000;

test('assertCanPromote: only live, not already promoted', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  assert.doesNotThrow(() => promo.assertCanPromote({ status: 'published', promotedUntil: null }, now));
  assert.doesNotThrow(() => promo.assertCanPromote({ status: 'published', promotedUntil: new Date(now - day) }, now));
  for (const status of ['draft', 'pending', 'reserved', 'sold', 'removed', 'expired', undefined]) {
    assert.throws(() => promo.assertCanPromote({ status }, now), { status: 409, code: 'NOT_PUBLISHED' }, String(status));
  }
  assert.throws(() => promo.assertCanPromote(null, now), { code: 'NOT_PUBLISHED' });
  assert.throws(() => promo.assertCanPromote({ status: 'published', promotedUntil: new Date(now.getTime() + day) }, now), { code: 'ALREADY_PROMOTED' });
});

test('isActive and endsAt', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  assert.equal(promo.isActive({ status: 'published', promotedUntil: new Date(now.getTime() + 1000) }, now), true);
  assert.equal(promo.isActive({ status: 'published', promotedUntil: now }, now), false);
  assert.equal(promo.isActive({ status: 'sold', promotedUntil: new Date(now.getTime() + day) }, now), false);
  assert.equal(promo.isActive({ status: 'published', promotedUntil: null }, now), false);
  assert.equal(promo.endsAt(now, 7).getTime(), now.getTime() + 7 * day);
});

test('windowFor: every car appears exactly once across pages, promoted first', () => {
  for (const k of [0, 1, 2, 3]) {
    for (const limit of [1, 2, 3, 5, 12]) {
      const promoted = Array.from({ length: k }, (_, i) => `P${i}`);
      const regular = Array.from({ length: 17 }, (_, i) => `R${i}`);
      const seen = [];
      for (let page = 1; page <= 40; page += 1) {
        const skip = (page - 1) * limit;
        const w = promo.windowFor(skip, limit, k);
        const items = [...promoted.slice(w.promotedFrom, w.promotedTo), ...regular.slice(w.regularSkip, w.regularSkip + w.regularLimit)];
        assert.ok(items.length <= limit, `k=${k} limit=${limit} page=${page}`);
        seen.push(...items);
      }
      assert.deepEqual(seen, [...promoted, ...regular], `k=${k} limit=${limit}`);
    }
  }
});

test('public listings never carry the promotion dates', () => {
  const pub = ctl._internal.toPublic({ _id: 1, make: 'T', promotedUntil: new Date(), promotedAt: new Date(), images: [] });
  assert.equal(pub.promotedUntil, undefined);
  assert.equal(pub.promotedAt, undefined);
});

test('a seller cannot set promotion fields through create or update', () => {
  const out = ctl._internal.pickWritable({ make: 'Toyota', promotedUntil: '2999-01-01', promotedAt: '2999-01-01', featured: true });
  assert.deepEqual(out, { make: 'Toyota' });
});

// ---- helpers for fake models ---------------------------------------
function run(handler, req) {
  return new Promise((resolve, reject) => {
    const out = { body: null };
    const res = { json: (b) => { out.body = b; resolve(out.body); }, status() { return this; } };
    handler(req, res, reject);
  });
}
function chain(value) {
  const c = { calls: [], sort(a) { c.calls.push(['sort', a]); return c; }, skip(a) { c.calls.push(['skip', a]); return c; }, limit(a) { c.calls.push(['limit', a]); return c; }, populate() { return c; }, select() { return c; }, lean: async () => value, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } };
  return c;
}
const car = (id, extra = {}) => ({ _id: id, make: 'Toyota', model: 'Prado', year: 2018, status: 'published', images: [], ...extra });

function stubModel(overrides) {
  const orig = {};
  for (const k of Object.keys(overrides)) { orig[k] = Vehicle[k]; Vehicle[k] = overrides[k]; }
  return () => { for (const k of Object.keys(orig)) Vehicle[k] = orig[k]; };
}

// ---- search --------------------------------------------------------
test('search: promoted cars lead page 1 with a label, regular ones skip them', async () => {
  const finds = [];
  const restore = stubModel({
    find: (filter) => {
      finds.push(filter);
      if (filter.promotedUntil) return chain([car('p1'), car('p2')]);
      return chain([car('r1'), car('r2'), car('r3')]);
    },
    countDocuments: async () => 30,
  });
  try {
    const out = await run(ctl.listVehicles, { query: { limit: '5' } });
    assert.deepEqual(out.data.map((v) => v._id), ['p1', 'p2', 'r1', 'r2', 'r3']);
    assert.deepEqual(out.data.map((v) => !!v.promoted), [true, true, false, false, false]);
    assert.equal(out.pagination.total, 32);
    assert.ok(finds[0].promotedUntil.$gt instanceof Date);
    assert.equal(finds[0].status, 'published');
    assert.deepEqual(finds[1]._id, { $nin: ['p1', 'p2'] });
  } finally { restore(); }
});

test('search: page 2 shows no promoted cars and skips past them', async () => {
  const seen = [];
  const restore = stubModel({
    find: (filter) => {
      if (filter.promotedUntil) return chain([car('p1'), car('p2')]);
      const c = chain([car('r9')]);
      seen.push(c);
      return c;
    },
    countDocuments: async () => 30,
  });
  try {
    const out = await run(ctl.listVehicles, { query: { limit: '5', page: '2' } });
    assert.ok(out.data.every((v) => !v.promoted));
    const calls = Object.fromEntries(seen[0].calls);
    assert.equal(calls.skip, 3); // 5 results before this page, minus the 2 promoted ones
    assert.equal(calls.limit, 5);
  } finally { restore(); }
});

test('search: no promoted block when sorting by price or when text searching', async () => {
  const filters = [];
  const restore = stubModel({
    find: (filter) => { filters.push(filter); return chain([car('r1')]); },
    countDocuments: async () => 1,
  });
  try {
    await run(ctl.listVehicles, { query: { sort: 'price-asc' } });
    await run(ctl.listVehicles, { query: { q: 'prado' } });
    assert.ok(filters.every((f) => !f.promotedUntil));
    assert.equal(filters.length, 2);
  } finally { restore(); }
});

// ---- start / stop ----------------------------------------------------
function req(extra = {}) {
  return { params: { id: 'v1' }, body: {}, userId: 's1', user: { role: 'seller' }, ip: '1.1.1.1', get: () => '', ...extra };
}

test('promote: starts for the configured days and checks the limit', async () => {
  let update;
  const restore = stubModel({
    findById: () => chain({ _id: 'v1', seller: 's1', status: 'published', promotedUntil: null }),
    findOneAndUpdate: async (filter, u) => { update = { filter, u }; return { _id: 'v1', seller: 's1', toObject() { return { _id: 'v1', promotedUntil: u.$set.promotedUntil }; } }; },
    countDocuments: async () => env.PROMOTION_MAX_ACTIVE,
  });
  try {
    const out = await run(ctl.promoteVehicle, req());
    assert.equal(update.filter.status, 'published');
    assert.ok(Array.isArray(update.filter.$or));
    const span = update.u.$set.promotedUntil.getTime() - update.u.$set.promotedAt.getTime();
    assert.equal(span, env.PROMOTION_DAYS * day);
    assert.equal(out.promotion.maxActive, env.PROMOTION_MAX_ACTIVE);
  } finally { restore(); }
});

test('promote: over the seller limit is undone and refused', async () => {
  let undo;
  const restore = stubModel({
    findById: () => chain({ _id: 'v1', seller: 's1', status: 'published', promotedUntil: null }),
    findOneAndUpdate: async () => ({ _id: 'v1', seller: 's1', toObject: () => ({}) }),
    countDocuments: async () => env.PROMOTION_MAX_ACTIVE + 1,
    updateOne: async (filter, u) => { undo = { filter, u }; return { modifiedCount: 1 }; },
  });
  try {
    await assert.rejects(() => run(ctl.promoteVehicle, req()), { status: 409, code: 'PROMOTION_LIMIT' });
    assert.deepEqual(undo.u.$set, { promotedUntil: null, promotedAt: null });
  } finally { restore(); }
});

test('promote: not yours, not live, already promoted, or a lost race', async () => {
  let restore = stubModel({ findById: () => chain({ _id: 'v1', seller: 'someone-else', status: 'published' }) });
  try { await assert.rejects(() => run(ctl.promoteVehicle, req()), { status: 403 }); } finally { restore(); }

  restore = stubModel({ findById: () => chain({ _id: 'v1', seller: 's1', status: 'sold' }) });
  try { await assert.rejects(() => run(ctl.promoteVehicle, req()), { code: 'NOT_PUBLISHED' }); } finally { restore(); }

  restore = stubModel({ findById: () => chain({ _id: 'v1', seller: 's1', status: 'published', promotedUntil: new Date(Date.now() + day) }) });
  try { await assert.rejects(() => run(ctl.promoteVehicle, req()), { code: 'ALREADY_PROMOTED' }); } finally { restore(); }

  restore = stubModel({
    findById: () => chain({ _id: 'v1', seller: 's1', status: 'published', promotedUntil: null }),
    findOneAndUpdate: async () => null,
  });
  try { await assert.rejects(() => run(ctl.promoteVehicle, req()), { status: 409 }); } finally { restore(); }
});

test('stop: the seller stops quietly; an admin is audited and the seller is told', async () => {
  sent.length = 0;
  const logged = [];
  const origRec = audit.record;
  audit.record = async (r, entry) => { logged.push(entry); };
  const restore = stubModel({
    findById: () => chain({ _id: 'v1', seller: 's1', year: 2018, make: 'Toyota', model: 'Prado' }),
    updateOne: async () => ({ modifiedCount: 1 }),
  });
  try {
    const own = await run(ctl.stopPromotion, req());
    assert.deepEqual(own, { ok: true, stopped: true });
    assert.equal(logged.length, 0);
    assert.equal(sent.length, 0);

    await run(ctl.stopPromotion, req({ userId: 'admin1', user: { role: 'admin' } }));
    assert.equal(logged[0].action, 'listing.unpromote');
    assert.equal(sent[0].userId, 's1');
  } finally { restore(); audit.record = origRec; }
});

test('promotion routes need a sign-in and a CSRF token', async () => {
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const id = '64b000000000000000000001';
    for (const method of ['POST', 'DELETE']) {
      const res = await fetch(`${base}/api/vehicles/${id}/promote`, { method, headers: { Origin: 'https://rotavo-motors.web.app' } });
      assert.equal(res.status, 403, method); // CSRF first
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/promotion.test.js
// PROJECT: Rotavo Motors
// =============================================================
