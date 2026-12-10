// =============================================================
// FILE: backend/tests/bulkPrice.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the bulk price change: the rules (percent limits, ids, rounding),
//   the controller with stand-in database calls (preview saves nothing, price
//   history is written, sold and foreign listings are skipped, one bad listing
//   does not stop the others) and that the route needs a sign-in.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const Vehicle = require('../src/models/Vehicle');
const TeamMember = require('../src/models/TeamMember');
const AuditLog = require('../src/models/AuditLog');
const rules = require('../src/services/bulkPriceService');
const { changePrices } = require('../src/controllers/bulkPriceController');

const ME = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);
const id = (n) => String(n).repeat(24).slice(0, 24);

test('parsePercent: a number from -50 to 50, not zero', () => {
  assert.equal(rules.parsePercent(-5), -5);
  assert.equal(rules.parsePercent('7.5'), 7.5);
  for (const bad of [0, 51, -50.1, 'abc', '', null, undefined, NaN, Infinity, {}]) {
    assert.throws(() => rules.parsePercent(bad), (e) => e.status === 400, String(bad));
  }
});

test('cleanIds: distinct valid ids only, at least one, at most 50', () => {
  assert.deepEqual(rules.cleanIds([ME, ME.toUpperCase(), 'nope', 5]), [ME]);
  assert.throws(() => rules.cleanIds([]), (e) => e.status === 400);
  assert.throws(() => rules.cleanIds('x'), (e) => e.status === 400);
  assert.throws(() => rules.cleanIds(['zz']), (e) => e.status === 400);
  const many = Array.from({ length: 51 }, (_, i) => i.toString(16).padStart(24, '0'));
  assert.throws(() => rules.cleanIds(many), (e) => e.status === 400 && /At most 50/.test(e.message));
});

test('newPrice: rounds to a whole shilling and never goes below the minimum', () => {
  assert.equal(rules.newPrice(450000000, -5), 427500000);
  assert.equal(rules.newPrice(99999, 10), 110000);
  assert.equal(rules.newPrice(10100, -50), rules.MIN_AMOUNT);
  assert.equal(rules.newPrice(0, 5), null);
  assert.equal(rules.newPrice('x', 5), null);
});

function fakeVehicle(over = {}) {
  const v = {
    _id: over._id || id('1'), seller: ME, status: 'published', year: 2016, make: 'Toyota', model: 'Prado',
    priceAmount: 100000000, priceCurrency: 'KES', priceHistory: [], createdAt: new Date(), saved: 0,
    async save() { this.saved += 1; }, ...over,
  };
  return v;
}

function run(body, user = ME) {
  const req = { userId: user, user: { role: 'seller' }, body, ip: '', headers: {} };
  return new Promise((resolve, reject) => {
    changePrices(req, { status() { return this; }, json: resolve, set() {} }, reject);
  });
}

async function withStubs(vehicles, fn, { member = null } = {}) {
  const saved = { f: Vehicle.findById, e: TeamMember.exists, a: AuditLog.create };
  const audits = [];
  Vehicle.findById = (i) => ({ select: async () => vehicles[i] || null });
  TeamMember.exists = async () => member;
  AuditLog.create = async (d) => { audits.push(d); return {}; };
  try { return await fn(audits); } finally { Vehicle.findById = saved.f; TeamMember.exists = saved.e; AuditLog.create = saved.a; }
}

test('preview (dryRun) shows the new prices and saves nothing', async () => {
  const v = fakeVehicle();
  await withStubs({ [v._id]: v }, async (audits) => {
    const out = await run({ ids: [v._id], percent: -10, dryRun: true });
    assert.equal(out.data.dryRun, true);
    assert.equal(out.data.changed, 1);
    assert.equal(out.data.results[0].to, 90000000);
    assert.equal(v.saved, 0);
    assert.equal(v.priceAmount, 100000000);
    assert.equal(audits.length, 0);
  });
});

test('a real change saves the price, writes history and is audited once', async () => {
  const v = fakeVehicle({ status: 'draft' });
  await withStubs({ [v._id]: v }, async (audits) => {
    const out = await run({ ids: [v._id], percent: 5 });
    assert.equal(v.priceAmount, 105000000);
    assert.equal(v.saved, 1);
    assert.equal(v.priceHistory.length, 2);
    assert.equal(v.priceHistory[1].amount, 105000000);
    assert.equal(out.data.changed, 1);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].action, 'listings.bulk_price');
  });
});

test('sold, missing and foreign listings are skipped with a reason; the rest still change', async () => {
  const good = fakeVehicle({ _id: id('1'), status: 'draft' });
  const sold = fakeVehicle({ _id: id('2'), status: 'sold' });
  const foreign = fakeVehicle({ _id: id('3'), seller: OTHER });
  await withStubs({ [good._id]: good, [sold._id]: sold, [foreign._id]: foreign }, async () => {
    const out = await run({ ids: [good._id, sold._id, foreign._id, id('4')], percent: -3 });
    const by = Object.fromEntries(out.data.results.map((r) => [r.id, r]));
    assert.equal(by[good._id].ok, true);
    assert.match(by[sold._id].error, /no longer be edited/);
    assert.match(by[foreign._id].error, /Not your listing/);
    assert.match(by[id('4')].error, /not found/);
    assert.equal(out.data.changed, 1);
    assert.equal(out.data.failed, 3);
    assert.equal(foreign.saved, 0);
    assert.equal(sold.saved, 0);
  });
});

test('dealer staff can change the dealer’s prices', async () => {
  const v = fakeVehicle({ status: 'draft', seller: OTHER });
  await withStubs({ [v._id]: v }, async () => {
    const out = await run({ ids: [v._id], percent: -2 });
    assert.equal(out.data.changed, 1);
  }, { member: { _id: 1 } });
});

test('bad input is refused before anything is read', async () => {
  await assert.rejects(() => run({ ids: [ME], percent: 80 }), (e) => e.status === 400);
  await assert.rejects(() => run({ ids: [], percent: 5 }), (e) => e.status === 400);
  await assert.rejects(() => run({ percent: 5 }), (e) => e.status === 400);
});

test('POST /api/vehicles/bulk-price needs a sign-in (and a CSRF token comes first)', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/vehicles/bulk-price`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.ok([401, 403].includes(res.status));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/bulkPrice.test.js
// PROJECT: Rotavo Motors
// =============================================================