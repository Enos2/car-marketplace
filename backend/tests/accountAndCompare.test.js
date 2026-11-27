// =============================================================
// FILE: backend/tests/accountAndCompare.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for:
//     - vehicle compare: id parsing and highlights
//     - account deletion blockers (fake models)
//     - the HTTP layer of the new routes on the real app, with no
//       database: compare input errors, sign-in required for export
//       and delete, CSRF required for delete, delete validation.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { _internal: vehicle } = require('../src/controllers/vehicleController');
const { _internal: account } = require('../src/controllers/accountController');

const GOOD_ORIGIN = 'https://rotavo-motors.web.app';
const ID_A = 'a'.repeat(24);
const ID_B = 'b'.repeat(24);
const ID_C = 'c'.repeat(24);
const ID_D = 'd'.repeat(24);
const ID_E = 'e'.repeat(24);

let server;
let base;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  server.close();
});

function cookieValue(res, name) {
  const hit = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0].slice(name.length + 1) : null;
}

async function csrfHeaders() {
  const res = await fetch(`${base}/api/auth/csrf`, { headers: { Origin: GOOD_ORIGIN } });
  const { csrfToken } = await res.json();
  return {
    Origin: GOOD_ORIGIN,
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrfToken,
    Cookie: `rm_csrf=${cookieValue(res, 'rm_csrf')}`,
  };
}

// ---------- compare: parseCompareIds -------------------------
test('compare ids: comma list and repeated keys both work, order is kept', () => {
  assert.deepEqual(vehicle.parseCompareIds({ ids: `${ID_B},${ID_A}` }), [ID_B, ID_A]);
  assert.deepEqual(vehicle.parseCompareIds({ ids: [ID_A, `${ID_B},${ID_C}`] }), [ID_A, ID_B, ID_C]);
  assert.deepEqual(vehicle.parseCompareIds({ ids: ` ${ID_A} , ${ID_B} ` }), [ID_A, ID_B]);
});

test('compare ids: duplicates collapse, so two copies of one car is not a comparison', () => {
  assert.throws(() => vehicle.parseCompareIds({ ids: `${ID_A},${ID_A}` }), /between 2 and 4/);
  assert.deepEqual(vehicle.parseCompareIds({ ids: `${ID_A},${ID_A},${ID_B}` }), [ID_A, ID_B]);
});

test('compare ids: must be 2 to 4 valid ObjectIds', () => {
  assert.throws(() => vehicle.parseCompareIds({}), /between 2 and 4/);
  assert.throws(() => vehicle.parseCompareIds({ ids: ID_A }), /between 2 and 4/);
  assert.throws(() => vehicle.parseCompareIds({ ids: [ID_A, ID_B, ID_C, ID_D, ID_E].join(',') }), /between 2 and 4/);
  assert.throws(() => vehicle.parseCompareIds({ ids: `${ID_A},not-an-id` }), /Invalid vehicle id/);
  assert.throws(() => vehicle.parseCompareIds({ ids: `${ID_A},${'z'.repeat(24)}` }), /Invalid vehicle id/);
  // Objects (?ids[a]=b) are ignored rather than crashing.
  assert.throws(() => vehicle.parseCompareIds({ ids: { a: ID_A } }), /between 2 and 4/);
});

test('compare ids: a flood of repeated keys is bounded', () => {
  const many = Array.from({ length: 5000 }, () => ID_A);
  assert.throws(() => vehicle.parseCompareIds({ ids: many }), /between 2 and 4/);
});

// ---------- compare: buildHighlights -------------------------
test('highlights: best price, mileage and year are picked; ties share the badge', () => {
  const cars = [
    { _id: 'a', priceAmount: 2_000_000, priceCurrency: 'KES', mileage: 90_000, mileageUnit: 'km', year: 2016 },
    { _id: 'b', priceAmount: 1_800_000, priceCurrency: 'KES', mileage: 60_000, mileageUnit: 'km', year: 2018 },
    { _id: 'c', priceAmount: 1_800_000, priceCurrency: 'KES', mileage: 70_000, mileageUnit: 'km', year: 2018 },
  ];
  const h = vehicle.buildHighlights(cars);
  assert.equal(h.sameCurrency, true);
  assert.deepEqual(h.lowestPrice, ['b', 'c']);
  assert.deepEqual(h.lowestMileage, ['b']);
  assert.deepEqual(h.newest, ['b', 'c']);
});

test('highlights: miles are converted before mileage is compared', () => {
  const cars = [
    { _id: 'km', priceAmount: 1, priceCurrency: 'KES', mileage: 70_000, mileageUnit: 'km', year: 2018 },
    { _id: 'mi', priceAmount: 1, priceCurrency: 'KES', mileage: 50_000, mileageUnit: 'mi', year: 2018 }, // ~80,467 km
  ];
  assert.deepEqual(vehicle.buildHighlights(cars).lowestMileage, ['km']);
});

test('highlights: price is NOT compared across currencies; all-equal values get no badge', () => {
  const mixed = vehicle.buildHighlights([
    { _id: 'a', priceAmount: 1_000_000, priceCurrency: 'KES', mileage: 1, year: 2018 },
    { _id: 'b', priceAmount: 9_000, priceCurrency: 'USD', mileage: 1, year: 2018 },
  ]);
  assert.equal(mixed.sameCurrency, false);
  assert.deepEqual(mixed.lowestPrice, []);
  assert.deepEqual(mixed.lowestMileage, []); // equal mileage: no winner
  assert.deepEqual(mixed.newest, []);        // equal year: no winner
});

// ---------- seller-safe view of a listing --------------------
test('forOwner: sellers keep moderation reasons but never see flags or photo fingerprints', () => {
  const doc = {
    _id: 'v1',
    make: 'Toyota',
    flags: { duplicateImage: true, riskScore: 80, riskReasons: [{ code: 'scam_phrases' }] },
    moderation: { reason: 'Photos are too dark' },
    images: [{ _id: 'i1', url: '/u/1.webp', thumbUrl: '/u/1t.webp', storageKey: 'k/1', sha256: 'aa', phash: 'bb', isPrimary: true }],
  };
  const out = vehicle.forOwner(doc);
  assert.equal(out.flags, undefined);
  assert.equal(out.moderation.reason, 'Photos are too dark');
  assert.deepEqual(out.images, [{ _id: 'i1', url: '/u/1.webp', thumbUrl: '/u/1t.webp', isPrimary: true }]);
  assert.equal(doc.flags.riskScore, 80); // the original is not mutated
});

test('forOwner: works on mongoose-style documents and tolerates missing images', () => {
  const asDoc = { toObject: () => ({ _id: 'v2', flags: { riskScore: 1 }, images: undefined }) };
  assert.deepEqual(vehicle.forOwner(asDoc), { _id: 'v2', images: [] });
  assert.deepEqual(vehicle.stripImages(null), []);
});

// ---------- deletion blockers (fake models) ------------------
test('deletion blockers: nothing active means the account can be closed', async () => {
  const none = { exists: async () => null };
  assert.deepEqual(await account.findDeletionBlockers('u1', { AuctionModel: none, ViewingModel: none }), []);
});

test('deletion blockers: each active obligation is reported', async () => {
  const queries = [];
  const AuctionModel = {
    exists: async (q) => { queries.push(q); return { _id: 1 }; },
  };
  const ViewingModel = { exists: async (q) => { queries.push(q); return { _id: 2 }; } };
  const reasons = await account.findDeletionBlockers('u1', { AuctionModel, ViewingModel });
  assert.equal(reasons.length, 3);
  assert.match(reasons[0], /auction/i);
  assert.match(reasons[1], /leading bidder|winner/i);
  assert.match(reasons[2], /viewing/i);

  // The viewing check must use the real field name and only open states.
  const viewingQuery = queries[2];
  assert.deepEqual(viewingQuery.bookingStatus.$in.sort(), ['confirmed', 'pending-payment', 'rescheduled']);
  assert.deepEqual(viewingQuery.$or, [{ buyer: 'u1' }, { seller: 'u1' }]);
});

// ---------- HTTP: compare ------------------------------------
test('GET /api/vehicles/compare: bad input is a 400 before any database work', async () => {
  const none = await fetch(`${base}/api/vehicles/compare`);
  assert.equal(none.status, 400);
  const one = await fetch(`${base}/api/vehicles/compare?ids=${ID_A}`);
  assert.equal(one.status, 400);
  const bad = await fetch(`${base}/api/vehicles/compare?ids=${ID_A},nope`);
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /Invalid vehicle id/);
});

test('GET /api/vehicles/compare is not swallowed by the /:id route', async () => {
  const res = await fetch(`${base}/api/vehicles/compare?ids=x`);
  const body = await res.json();
  // If "compare" had been read as an :id we would see an id-validation message instead.
  assert.match(body.error, /between 2 and 4|Invalid vehicle id/);
  assert.equal(res.status, 400);
});

// ---------- HTTP: account ------------------------------------
test('GET /api/account/export needs a signed-in user', async () => {
  const res = await fetch(`${base}/api/account/export`, { headers: { Origin: GOOD_ORIGIN } });
  assert.equal(res.status, 401);
});

test('POST /api/account/delete: CSRF is enforced first', async () => {
  const res = await fetch(`${base}/api/account/delete`, {
    method: 'POST',
    headers: { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'x', confirm: 'DELETE' }),
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'CSRF_INVALID');
});

test('POST /api/account/delete: a foreign origin is rejected even with a token', async () => {
  const headers = await csrfHeaders();
  headers.Origin = 'https://evil.example';
  const res = await fetch(`${base}/api/account/delete`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ password: 'x', confirm: 'DELETE' }),
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'ORIGIN_NOT_ALLOWED');
});

test('POST /api/account/delete: valid CSRF but no sign-in is a 401', async () => {
  const res = await fetch(`${base}/api/account/delete`, {
    method: 'POST',
    headers: await csrfHeaders(),
    body: JSON.stringify({ password: 'x', confirm: 'DELETE' }),
  });
  assert.equal(res.status, 401);
});

// =============================================================
// END OF FILE: backend/tests/accountAndCompare.test.js
// =============================================================
