// =============================================================
// FILE: backend/tests/vin.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for VIN and chassis numbers: validation and masking, the
//   duplicate-VIN risk signal, CSV import, and what the public sees.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const vin = require('../src/services/vinService');
const { assessListing, assessAndStore } = require('../src/services/listingRiskService');
const { buildRows } = require('../src/services/csvImportService');
const { pickWritable, toPublic } = require('../src/controllers/vehicleController')._internal;

const GOOD_VIN = '1M8GDM9AXKP042788'; // check digit X is correct

test('classify tells a VIN from a chassis number from junk', () => {
  assert.equal(vin.classify(GOOD_VIN), 'vin');
  assert.equal(vin.classify(' 1m8gdm9axkp042788 '), 'vin');
  assert.equal(vin.classify('GRX130-1234567'), 'chassis');
  assert.equal(vin.classify('NZE141 123456'), 'chassis');
  for (const bad of ['', 'abc', '1M8GDM9AXKP04278I', '1M8GDM9AXKP04278O', '1M8GDM9AXKP04278Q', 'ABCDEFGH', '---------', 'A'.repeat(21), '12', '<script>alert(1)</script>', null, undefined]) {
    assert.equal(vin.classify(bad), null, String(bad));
  }
});

test('check digit is reported but never required', () => {
  assert.equal(vin.checkDigitValid(GOOD_VIN), true);
  assert.equal(vin.checkDigitValid('11111111111111111'), true);
  assert.equal(vin.checkDigitValid('1M8GDM9A1KP042788'), false);
  assert.equal(vin.checkDigitValid('GRX130-1234567'), false);
  // a VIN with a wrong check digit is still accepted (Japanese and European cars)
  assert.equal(vin.cleanVin('1M8GDM9A1KP042788'), '1M8GDM9A1KP042788');
});

test('cleanVin: not provided, empty, valid and invalid', () => {
  assert.equal(vin.cleanVin(undefined), undefined);
  assert.equal(vin.cleanVin(null), '');
  assert.equal(vin.cleanVin(''), '');
  assert.equal(vin.cleanVin('   '), '');
  assert.equal(vin.cleanVin(' 1m8g dm9a xkp 042788 '), GOOD_VIN);
  for (const bad of ['nope', '1M8GDM9AXKP04278I', 12345678, {}, [], true]) {
    assert.throws(() => vin.cleanVin(bad), { status: 400, code: 'INVALID_VIN' }, String(bad));
  }
});

test('mask shows only the maker code and the last digits', () => {
  assert.equal(vin.mask(GOOD_VIN), '1M8••••••••••2788'.replace('••••••••••', '•'.repeat(10)));
  assert.equal(vin.mask(GOOD_VIN).length, 17);
  assert.ok(!vin.mask(GOOD_VIN).includes('GDM9AXKP04'));
  assert.equal(vin.mask('GRX130-1234567'), 'GRX•••••••4567');
  assert.equal(vin.mask('AB123'), '••123');
  assert.equal(vin.mask(''), '');
  assert.equal(vin.mask(null), '');
});

test('pickWritable accepts a VIN, cleans it, and refuses a bad one', () => {
  assert.equal(pickWritable({ vin: ' 1m8gdm9axkp042788' }).vin, GOOD_VIN);
  assert.equal(pickWritable({ vin: null }).vin, '');
  assert.deepEqual(pickWritable({ make: 'Toyota' }), { make: 'Toyota' });
  assert.throws(() => pickWritable({ vin: 'bad' }), { code: 'INVALID_VIN' });
});

test('the public sees a masked VIN, never the full one', () => {
  const pub = toPublic({ _id: 1, make: 'Toyota', vin: GOOD_VIN, flags: { riskScore: 9 }, images: [] });
  assert.equal(pub.vin, undefined);
  assert.equal(pub.vinMasked, vin.mask(GOOD_VIN));
  assert.equal(pub.flags, undefined);
  assert.ok(!JSON.stringify(pub).includes(GOOD_VIN));
  const none = toPublic({ _id: 2, make: 'Toyota', vin: '', images: [] });
  assert.equal(none.vinMasked, undefined);
});

test('risk: the same VIN on another seller adds 40 points', () => {
  const car = { year: 2020, mileage: 50000, mileageUnit: 'km', priceAmount: 100, priceCurrency: 'KES', images: [{}, {}, {}], description: '' };
  const clean = assessListing(car, { comparablePrices: [] });
  const dup = assessListing(car, { comparablePrices: [], duplicateVin: true });
  assert.equal(dup.score - clean.score, 40);
  assert.ok(dup.reasons.some((r) => r.code === 'duplicate_vin'));
  assert.ok(!clean.reasons.some((r) => r.code === 'duplicate_vin'));
});

test('assessAndStore looks for the VIN on a different seller only', async () => {
  const queries = [];
  const VehicleModel = {
    find: () => ({ select: () => ({ limit: () => ({ lean: async () => [] }) }) }),
    findOne: (q) => { queries.push(q); return { select: () => ({ lean: async () => ({ _id: 'other' }) }) }; },
  };
  const UserModel = { findById: () => ({ select: () => ({ lean: async () => ({ createdAt: new Date('2020-01-01') }) }) }) };
  const car = { _id: 'v1', seller: 's1', vin: GOOD_VIN, make: 'Toyota', model: 'Prado', year: 2020, priceCurrency: 'KES', priceAmount: 100, images: [], flags: {} };
  const out = await assessAndStore(car, { VehicleModel, UserModel });
  assert.ok(out.reasons.some((r) => r.code === 'duplicate_vin'));
  assert.equal(queries.length, 1);
  assert.equal(queries[0].vin, GOOD_VIN);
  assert.deepEqual(queries[0].seller, { $ne: 's1' });
  assert.deepEqual(queries[0]._id, { $ne: 'v1' });
  assert.ok(!queries[0].status.$in.includes('draft') && !queries[0].status.$in.includes('removed') && !queries[0].status.$in.includes('rejected'));

  // no VIN on the listing: no VIN lookup at all
  queries.length = 0;
  const noVin = await assessAndStore({ ...car, vin: '' }, { VehicleModel, UserModel });
  assert.equal(queries.length, 0);
  assert.ok(!noVin.reasons.some((r) => r.code === 'duplicate_vin'));
});

test('CSV import reads a vin column and reports a bad one on its row', () => {
  const csv = [
    'make,model,year,price,mileage,vin',
    `Toyota,Prado,2018,5000000,80000,${GOOD_VIN}`,
    'Toyota,Axio,2015,1500000,90000,nzE141-123456',
    'Toyota,Vitz,2016,1000000,70000,not a vin!',
    'Toyota,Fit,2016,1000000,70000,',
  ].join('\n');
  const { rows, fatal } = buildRows(csv, { enums: {} });
  assert.equal(fatal, null);
  assert.equal(rows[0].data.vin, GOOD_VIN);
  assert.equal(rows[1].data.vin, 'NZE141-123456');
  assert.ok(rows[2].errors.some((e) => e.startsWith('vin:')));
  assert.equal(rows[3].data.vin, undefined);
  assert.deepEqual(rows[3].errors, []);
});

test('GET /api/vehicles/mine/:id needs a sign-in (full VIN is never public)', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/vehicles/mine/64b000000000000000000001`);
    assert.equal(res.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/vin.test.js
// PROJECT: Rotavo Motors
// =============================================================
