// =============================================================
// FILE: backend/tests/sellerContact.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the seller phone / WhatsApp reveal: the pure rules, the
//   controller's guard cases (using stand-in database calls) and that the
//   route needs a sign-in.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildContact } = require('../src/services/sellerContactService');
const Vehicle = require('../src/models/Vehicle');
const User = require('../src/models/User');
const SellerProfile = require('../src/models/SellerProfile');
const Block = require('../src/models/Block');
const { getSellerContact } = require('../src/controllers/sellerContactController');

const lean = (value) => ({ select: () => ({ lean: async () => value }) });

function run(req) {
  return new Promise((resolve, reject) => {
    const res = { json: resolve, set() {} };
    getSellerContact(req, res, reject);
  });
}

async function withStubs(stubs, fn) {
  const saved = {
    vFind: Vehicle.findById, uFind: User.findById, pFind: SellerProfile.findOne, bFind: Block.find,
  };
  Vehicle.findById = () => lean(stubs.vehicle);
  User.findById = () => lean(stubs.seller);
  SellerProfile.findOne = () => lean(stubs.profile);
  Block.find = () => ({ select: () => ({ limit: () => ({ lean: async () => stubs.blocks || [] }) }) });
  try { return await fn(); } finally {
    Vehicle.findById = saved.vFind; User.findById = saved.uFind; SellerProfile.findOne = saved.pFind; Block.find = saved.bFind;
  }
}

const SELLER = { status: 'active', contactPreferences: { showPhone: true, whatsappEnabled: true } };
const PROFILE = { publicPhone: '0712 345 678' };
const VEHICLE = { seller: '507f1f77bcf86cd799439011', status: 'published' };
const REQ = { params: { id: '507f1f77bcf86cd799439012' }, userId: '507f1f77bcf86cd799439099' };

test('buildContact: shared number is returned in international form with the WhatsApp flag', () => {
  assert.deepEqual(buildContact(SELLER, PROFILE), { available: true, phone: '+254712345678', whatsapp: true });
  assert.deepEqual(
    buildContact({ contactPreferences: { showPhone: true } }, { publicPhone: '+254112345678' }),
    { available: true, phone: '+254112345678', whatsapp: false }
  );
});

test('buildContact: nothing is shown unless the seller opted in with a valid number', () => {
  assert.deepEqual(buildContact({ contactPreferences: { showPhone: false, whatsappEnabled: true } }, PROFILE), { available: false });
  assert.deepEqual(buildContact({}, PROFILE), { available: false });
  assert.deepEqual(buildContact(SELLER, { publicPhone: '12345' }), { available: false });
  assert.deepEqual(buildContact(SELLER, null), { available: false });
  assert.deepEqual(buildContact(null, null), { available: false });
});

test('buildContact: only phone fields ever come back (no email, no ids)', () => {
  const out = buildContact({ ...SELLER, email: 'a@b.c' }, { ...PROFILE, publicEmail: 'x@y.z' });
  assert.deepEqual(Object.keys(out).sort(), ['available', 'phone', 'whatsapp']);
});

test('controller: a signed-in buyer gets the number when the seller shares it', async () => {
  const out = await withStubs({ vehicle: VEHICLE, seller: SELLER, profile: PROFILE }, () => run(REQ));
  assert.deepEqual(out.data, { available: true, phone: '+254712345678', whatsapp: true });
});

test('controller: unavailable for a missing or unpublished listing, an inactive seller or the seller themself', async () => {
  const none = { data: { available: false } };
  assert.deepEqual(await withStubs({ vehicle: null }, () => run(REQ)), none);
  assert.deepEqual(await withStubs({ vehicle: { ...VEHICLE, status: 'draft' } }, () => run(REQ)), none);
  assert.deepEqual(await withStubs({ vehicle: VEHICLE, seller: { ...SELLER, status: 'suspended' }, profile: PROFILE }, () => run(REQ)), none);
  assert.deepEqual(await withStubs({ vehicle: VEHICLE, seller: SELLER, profile: PROFILE }, () => run({ ...REQ, userId: VEHICLE.seller })), none);
});

test('controller: blocked in either direction gives no number', async () => {
  const none = { data: { available: false } };
  const byThem = [{ blocker: VEHICLE.seller }];
  const byMe = [{ blocker: REQ.userId }];
  assert.deepEqual(await withStubs({ vehicle: VEHICLE, seller: SELLER, profile: PROFILE, blocks: byThem }, () => run(REQ)), none);
  assert.deepEqual(await withStubs({ vehicle: VEHICLE, seller: SELLER, profile: PROFILE, blocks: byMe }, () => run(REQ)), none);
});

test('GET /api/vehicles/:id/seller-contact needs a sign-in', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/vehicles/507f1f77bcf86cd799439012/seller-contact`);
    assert.equal(res.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/sellerContact.test.js
// PROJECT: Rotavo Motors
// =============================================================
