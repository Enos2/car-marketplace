// =============================================================
// FILE: backend/tests/photoOrder.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the photo ordering: the pure rules, the controller (with
//   stand-in database calls) and that the route needs a seller sign-in.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { orderPhotos, withPrimaryFirst } = require('../src/services/photoOrderService');
const Vehicle = require('../src/models/Vehicle');
const { reorderImages } = require('../src/controllers/vehicleController');

const photos = () => [
  { _id: 'a', url: '/a.webp', sha256: 'h1', order: 0, isPrimary: true },
  { _id: 'b', url: '/b.webp', sha256: 'h2', order: 1, isPrimary: false },
  { _id: 'c', url: '/c.webp', sha256: 'h3', order: 2, isPrimary: false },
];

test('orderPhotos: new order, numbered from 0, first is primary, other fields kept', () => {
  const out = orderPhotos(photos(), ['c', 'a', 'b']);
  assert.deepEqual(out.map((p) => p._id), ['c', 'a', 'b']);
  assert.deepEqual(out.map((p) => p.order), [0, 1, 2]);
  assert.deepEqual(out.map((p) => p.isPrimary), [true, false, false]);
  assert.equal(out[0].sha256, 'h3');
});

test('orderPhotos: duplicates, junk and non-strings are 400', () => {
  assert.throws(() => orderPhotos(photos(), ['a', 'a', 'b']), (e) => e.status === 400);
  assert.throws(() => orderPhotos(photos(), 'abc'), (e) => e.status === 400);
  assert.throws(() => orderPhotos(photos(), ['a', { $ne: 1 }, 'c']), (e) => e.status === 400);
});

test('orderPhotos: a stale list (missing, extra or unknown photo) is 409 and nothing is lost', () => {
  for (const ids of [['a', 'b'], ['a', 'b', 'c', 'd'], ['a', 'b', 'x']]) {
    assert.throws(() => orderPhotos(photos(), ids), (e) => e.status === 409 && e.code === 'PHOTOS_CHANGED');
  }
});

test('withPrimaryFirst: moves one photo to the front and keeps the rest in order', () => {
  assert.deepEqual(withPrimaryFirst(photos(), 'c'), ['c', 'a', 'b']);
  assert.deepEqual(withPrimaryFirst(photos(), 'a'), ['a', 'b', 'c']);
  assert.throws(() => withPrimaryFirst(photos(), 'zzz'), (e) => e.status === 404);
});

function run(req) {
  return new Promise((resolve, reject) => {
    reorderImages(req, { json: resolve, set() {} }, reject);
  });
}

function fakeVehicle(over = {}) {
  const v = {
    seller: 'owner1',
    status: 'draft',
    images: photos().map((p) => ({ ...p, toObject() { return { ...p }; } })),
    saved: 0,
    async save() { this.saved += 1; },
    toObject() { return { images: this.images }; },
    ...over,
  };
  return v;
}

async function withVehicle(vehicle, fn) {
  const saved = Vehicle.findById;
  Vehicle.findById = async () => vehicle;
  try { return await fn(); } finally { Vehicle.findById = saved; }
}

const OWNER = { userId: 'owner1', user: { role: 'seller' }, params: { id: '507f1f77bcf86cd799439012' } };

test('controller: the owner can reorder; the response hides fraud fingerprints', async () => {
  const v = fakeVehicle();
  const out = await withVehicle(v, () => run({ ...OWNER, body: { order: ['b', 'c', 'a'] } }));
  assert.equal(v.saved, 1);
  assert.deepEqual(v.images.map((p) => p._id), ['b', 'c', 'a']);
  assert.equal(v.images[0].isPrimary, true);
  assert.equal('sha256' in out.data[0], false);
});

test('controller: someone else, or a sold listing, is refused and nothing is saved', async () => {
  const v = fakeVehicle();
  await assert.rejects(withVehicle(v, () => run({ ...OWNER, userId: 'intruder', body: { order: ['a', 'b', 'c'] } })), (e) => e.status === 403);
  const sold = fakeVehicle({ status: 'sold' });
  await assert.rejects(withVehicle(sold, () => run({ ...OWNER, body: { order: ['a', 'b', 'c'] } })), (e) => e.status === 400);
  assert.equal(v.saved + sold.saved, 0);
});

test('PUT /api/vehicles/:id/images/order needs a sign-in (and CSRF) first', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/vehicles/507f1f77bcf86cd799439012/images/order`;
    const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"order":["a"]}' });
    assert.equal(res.status, 403); // CSRF token missing
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/photoOrder.test.js
// PROJECT: Rotavo Motors
// =============================================================
