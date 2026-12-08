// =============================================================
// FILE: backend/tests/duplicateListing.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks "duplicate listing": what a copy keeps and drops, who may make
//   one, the draft limit (with stand-in database calls) and that the route
//   needs a sign-in.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const Vehicle = require('../src/models/Vehicle');
const TeamMember = require('../src/models/TeamMember');
const AuditLog = require('../src/models/AuditLog');
const { buildCopy, MAX_DRAFTS } = require('../src/services/duplicateListingService');
const { duplicateListing } = require('../src/controllers/duplicateListingController');

const OWNER = 'a'.repeat(24);
const OTHER = 'c'.repeat(24);
const SRC_ID = 'd'.repeat(24);

const source = () => ({
  _id: SRC_ID, seller: OWNER, status: 'published', make: 'Toyota', model: 'Harrier', trim: 'Premium', year: 2018,
  priceAmount: 350000000, priceCurrency: 'KES', negotiable: true, mileage: 64000, mileageUnit: 'km',
  condition: 'used', bodyType: 'suv', fuelType: 'petrol', transmission: 'automatic',
  location: { country: 'Kenya', county: 'Nairobi', city: 'Westlands', extra: 'x' },
  description: 'Clean car', features: ['Sunroof', 5, 'Leather'],
  vin: 'JTMBFREV0JD123456', images: [{ url: '/a.webp' }], flags: { riskScore: 70 }, stats: { views: 9 },
  promotedUntil: new Date(), history: { owners: 2, inspected: true }, moderation: { reason: 'ok' },
});

function run(req) {
  return new Promise((resolve, reject) => {
    const res = { status() { return this; }, json: resolve };
    duplicateListing(req, res, reject);
  });
}

async function withStubs({ src, drafts = 0, member = null }, fn) {
  const saved = { f: Vehicle.findById, c: Vehicle.countDocuments, k: Vehicle.create, e: TeamMember.exists, a: AuditLog.create };
  const created = [];
  Vehicle.findById = async () => src;
  Vehicle.countDocuments = async () => drafts;
  Vehicle.create = async (doc) => { created.push(doc); return { ...doc, _id: 'e'.repeat(24), toObject() { return { ...doc, _id: 'e'.repeat(24) }; } }; };
  TeamMember.exists = async () => member;
  AuditLog.create = async () => ({});
  try { return await fn(created); } finally {
    Vehicle.findById = saved.f; Vehicle.countDocuments = saved.c; Vehicle.create = saved.k; TeamMember.exists = saved.e; AuditLog.create = saved.a;
  }
}

test('buildCopy keeps the descriptive fields and drops everything car-specific', () => {
  const out = buildCopy(source());
  assert.equal(out.make, 'Toyota');
  assert.equal(out.priceAmount, 350000000);
  assert.deepEqual(out.location, { country: 'Kenya', county: 'Nairobi', city: 'Westlands' });
  assert.deepEqual(out.features, ['Sunroof', 'Leather']);
  for (const k of ['vin', 'images', 'flags', 'stats', 'promotedUntil', 'history', 'moderation', 'status', '_id', 'seller']) {
    assert.equal(k in out, false, k);
  }
});

test('buildCopy tolerates empty input', () => {
  const out = buildCopy(null);
  assert.deepEqual(out.features, []);
  assert.equal(typeof out.location, 'object');
});

test('the owner gets a new draft under their own account, with no photos or VIN', async () => {
  await withStubs({ src: source() }, async (created) => {
    const out = await run({ userId: OWNER, user: { role: 'seller' }, params: { id: SRC_ID }, ip: '' });
    assert.equal(created.length, 1);
    assert.equal(created[0].status, 'draft');
    assert.equal(String(created[0].seller), OWNER);
    assert.equal('images' in created[0], false);
    assert.equal('vin' in created[0], false);
    assert.equal(out.data.status, 'draft');
    assert.equal('flags' in out.data, false);
  });
});

test('dealer staff can copy, and the copy still belongs to the dealer', async () => {
  await withStubs({ src: source(), member: { _id: 1 } }, async (created) => {
    await run({ userId: OTHER, user: { role: 'seller' }, params: { id: SRC_ID }, ip: '' });
    assert.equal(String(created[0].seller), OWNER);
  });
});

test('a stranger is refused and nothing is created', async () => {
  await withStubs({ src: source(), member: null }, async (created) => {
    await assert.rejects(() => run({ userId: OTHER, user: { role: 'seller' }, params: { id: SRC_ID }, ip: '' }), (e) => e.status === 403);
    assert.equal(created.length, 0);
  });
});

test('missing, removed and bad ids are refused', async () => {
  await withStubs({ src: null }, async () => {
    await assert.rejects(() => run({ userId: OWNER, user: { role: 'seller' }, params: { id: SRC_ID }, ip: '' }), (e) => e.status === 404);
    await assert.rejects(() => run({ userId: OWNER, user: { role: 'seller' }, params: { id: 'zzz' }, ip: '' }), (e) => e.status === 400);
  });
  await withStubs({ src: { ...source(), status: 'removed' } }, async () => {
    await assert.rejects(() => run({ userId: OWNER, user: { role: 'seller' }, params: { id: SRC_ID }, ip: '' }), (e) => e.status === 404);
  });
});

test('too many drafts stops the copy', async () => {
  await withStubs({ src: source(), drafts: MAX_DRAFTS }, async (created) => {
    await assert.rejects(() => run({ userId: OWNER, user: { role: 'seller' }, params: { id: SRC_ID }, ip: '' }), (e) => e.status === 400);
    assert.equal(created.length, 0);
  });
});

test('POST /api/vehicles/:id/duplicate is protected by CSRF first', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/vehicles/507f1f77bcf86cd799439012/duplicate`;
    const res = await fetch(url, { method: 'POST' });
    assert.equal(res.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/duplicateListing.test.js
// PROJECT: Rotavo Motors
// =============================================================