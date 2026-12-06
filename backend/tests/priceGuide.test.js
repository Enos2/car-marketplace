// =============================================================
// FILE: backend/tests/priceGuide.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose: tests for the seller price guide (service, controller, route access).
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGuide } = require('../src/services/priceInsightService');
const Vehicle = require('../src/models/Vehicle');
const ctl = require('../src/controllers/priceGuideController');

const rows = (arr, cur = 'KES') => arr.map((p) => ({ priceAmount: p, priceCurrency: cur }));

test('buildGuide: range, median and suggested band', () => {
  const g = buildGuide(rows([100, 200, 300, 400, 500]), 'KES');
  assert.equal(g.available, true);
  assert.equal(g.comparables, 5);
  assert.equal(g.low, 100);
  assert.equal(g.high, 500);
  assert.equal(g.median, 300);
  assert.equal(g.suggestedLow, 285);
  assert.equal(g.suggestedHigh, 315);
});

test('buildGuide: too few, other currency and bad rows are not enough data', () => {
  assert.equal(buildGuide(rows([100, 200]), 'KES').available, false);
  assert.equal(buildGuide(rows([100, 200, 300], 'USD'), 'KES').available, false);
  assert.equal(buildGuide([{ priceAmount: 0, priceCurrency: 'KES' }, null && 1].filter(Boolean), 'KES').available, false);
  assert.equal(buildGuide(undefined, 'KES').available, false);
});

test('parseGuideQuery: accepts good input and rejects bad input', () => {
  const ok = ctl._internal.parseGuideQuery({ make: ' Toyota ', model: 'Prado', year: '2018' });
  assert.deepEqual(ok, { make: 'Toyota', model: 'Prado', year: 2018, currency: 'KES' });
  assert.equal(ctl._internal.parseGuideQuery({ make: 'A', model: 'B', year: '2018', currency: 'usd' }).currency, 'USD');
  for (const bad of [
    {}, { make: 'A' }, { make: 'A', model: 'B' },
    { make: 'A', model: 'B', year: '1800' },
    { make: 'A', model: 'B', year: 'abc' },
    { make: 'A', model: 'B', year: '2018', currency: 'EUR' },
  ]) {
    assert.throws(() => ctl._internal.parseGuideQuery(bad), (e) => e.status === 400);
  }
});

test('getPriceGuide escapes regex input and returns only prices', async () => {
  let seen;
  const orig = Vehicle.find;
  Vehicle.find = (f) => { seen = f; return { select() { return this; }, limit() { return this; }, lean: async () => rows([100, 200, 300]) }; };
  try {
    const out = await new Promise((resolve, reject) => {
      ctl.getPriceGuide({ query: { make: 'Toy.*', model: 'Prado', year: '2018' } }, { set() {}, json: resolve }, reject);
    });
    assert.equal(out.data.available, true);
    assert.deepEqual(Object.keys(out.data).sort(), ['available', 'comparables', 'currency', 'high', 'low', 'median', 'suggestedHigh', 'suggestedLow']);
    assert.equal(seen.make.test('Toy.*'), true);
    assert.equal(seen.make.test('Toyota'), false);
    assert.equal(seen.status, 'published');
    assert.deepEqual(seen.year, { $gte: 2016, $lte: 2020 });
  } finally {
    Vehicle.find = orig;
  }
});

test('GET /api/vehicles/price-guide needs a signed-in seller', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/vehicles/price-guide?make=A&model=B&year=2018`);
    assert.equal(res.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/priceGuide.test.js
// PROJECT: Rotavo Motors
// =============================================================
