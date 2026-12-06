// =============================================================
// FILE: backend/tests/priceDrop.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose: tests for the price-drop badge rules and the Vehicle save hook.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { computeDrop, isRecentDrop } = require('../src/services/priceDrop');
const Vehicle = require('../src/models/Vehicle');
const ctl = require('../src/controllers/vehicleController');

const at = (d) => new Date(Date.UTC(2026, 11, d));

test('computeDrop: a lower last price gives percent and time', () => {
  const d = computeDrop([
    { amount: 1000000, currency: 'KES', at: at(1) },
    { amount: 900000, currency: 'KES', at: at(5) },
  ]);
  assert.equal(d.percent, 10);
  assert.equal(d.at.getTime(), at(5).getTime());
});

test('computeDrop: rise, equal, tiny, currency change and short history give null', () => {
  assert.equal(computeDrop([{ amount: 1, currency: 'KES' }, { amount: 2, currency: 'KES' }]), null);
  assert.equal(computeDrop([{ amount: 100, currency: 'KES' }, { amount: 100, currency: 'KES' }]), null);
  assert.equal(computeDrop([{ amount: 1000, currency: 'KES' }, { amount: 990, currency: 'KES' }]), null);
  assert.equal(computeDrop([{ amount: 1000, currency: 'KES' }, { amount: 500, currency: 'USD' }]), null);
  assert.equal(computeDrop([{ amount: 1000, currency: 'KES' }]), null);
  assert.equal(computeDrop(undefined), null);
});

test('computeDrop: only the last change counts', () => {
  const d = computeDrop([
    { amount: 1000, currency: 'KES', at: at(1) },
    { amount: 800, currency: 'KES', at: at(2) },
    { amount: 900, currency: 'KES', at: at(3) },
  ]);
  assert.equal(d, null);
});

test('isRecentDrop: true for 14 days, false after or when missing', () => {
  const v = { priceDroppedAt: at(1), priceDropPercent: 5 };
  assert.equal(isRecentDrop(v, at(10)), true);
  assert.equal(isRecentDrop(v, at(15)), true);
  assert.equal(isRecentDrop(v, at(16)), false);
  assert.equal(isRecentDrop({ priceDroppedAt: null, priceDropPercent: 0 }, at(2)), false);
  assert.equal(isRecentDrop(null), false);
});

test('Vehicle save hook sets and clears the drop fields', () => {
  const run = (doc) => new Promise((resolve, reject) => {
    const hook = Vehicle.schema.s.hooks._pres
      .get('save')
      .map((p) => p.fn)
      .find((fn) => fn.name === 'priceDropHook');
    assert.ok(hook, 'priceDropHook is registered');
    hook.call(doc, (err) => (err ? reject(err) : resolve(doc)));
  });
  const doc = {
    isModified: (k) => k === 'priceHistory',
    priceHistory: [
      { amount: 2000000, currency: 'KES', at: at(1) },
      { amount: 1800000, currency: 'KES', at: at(2) },
    ],
  };
  return run(doc).then((d) => {
    assert.equal(d.priceDropPercent, 10);
    assert.equal(d.priceDroppedAt.getTime(), at(2).getTime());
    d.priceHistory.push({ amount: 1900000, currency: 'KES', at: at(3) });
    return run(d);
  }).then((d) => {
    assert.equal(d.priceDropPercent, 0);
    assert.equal(d.priceDroppedAt, null);
  });
});

test('buildPublicFilter: priceDrop=true limits to the last 14 days', () => {
  const before = Date.now();
  const f = ctl._internal.buildPublicFilter({ priceDrop: 'true' });
  const cutoff = f.priceDroppedAt.$gte.getTime();
  assert.ok(Math.abs(before - 14 * 86400000 - cutoff) < 5000);
  assert.equal(ctl._internal.buildPublicFilter({}).priceDroppedAt, undefined);
  assert.equal(ctl._internal.buildPublicFilter({ priceDrop: 'yes' }).priceDroppedAt, undefined);
});

// =============================================================
// END OF FILE: backend/tests/priceDrop.test.js
// PROJECT: Rotavo Motors
// =============================================================
