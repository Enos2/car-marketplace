// =============================================================
// FILE: backend/tests/publicSeller.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the two public seller reads (the profile and the seller's
//   listings), using stand-in database calls:
//   - The seller's phone number is never in the public profile, even when
//     the seller switched "show my phone" on (signed-in buyers get it from
//     the listing page instead).
//   - The public email appears only when the seller chose to show it.
//   - The seller's listings never include the full VIN, fraud flags,
//     moderator notes, promotion details or photo fingerprints.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const SellerProfile = require('../src/models/SellerProfile');
const Vehicle = require('../src/models/Vehicle');
const Inquiry = require('../src/models/Inquiry');
const Review = require('../src/models/Review');
const { getPublicSeller, getPublicSellerVehicles } = require('../src/controllers/sellerController');

const ID = String(new mongoose.Types.ObjectId());

function call(handler, req) {
  return new Promise((resolve, reject) => {
    handler({ query: {}, ...req }, { json: resolve, set() {} }, reject);
  });
}

async function withStubs(stubs, fn) {
  const saved = {
    u: User.findById, p: SellerProfile.findOne, i: Inquiry.find, r: Review.aggregate,
    vf: Vehicle.find, vc: Vehicle.countDocuments,
  };
  User.findById = () => ({ select: () => ({ lean: async () => stubs.user }) });
  SellerProfile.findOne = () => ({ lean: async () => stubs.profile });
  Inquiry.find = () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) });
  Review.aggregate = async () => [];
  Vehicle.find = () => {
    const chain = { select: () => chain, sort: () => chain, skip: () => chain, limit: () => chain, lean: async () => stubs.vehicles || [] };
    return chain;
  };
  Vehicle.countDocuments = async () => (stubs.vehicles || []).length;
  try { return await fn(); } finally {
    User.findById = saved.u; SellerProfile.findOne = saved.p; Inquiry.find = saved.i; Review.aggregate = saved.r;
    Vehicle.find = saved.vf; Vehicle.countDocuments = saved.vc;
  }
}

const PROFILE = { sellerType: 'dealer', businessName: 'Demo Motors', about: 'Hi', location: {}, publicEmail: 'shop@example.com', publicPhone: '0712 345 678' };

test('public profile: the phone number is never included, even when the seller shows it', async () => {
  const user = { _id: ID, name: 'Demo', role: 'seller', verificationStatus: 'verified', contactPreferences: { showPhone: true, showEmail: true, whatsappEnabled: true } };
  const out = await withStubs({ user, profile: PROFILE }, () => call(getPublicSeller, { params: { id: ID } }));
  assert.equal('publicPhone' in out.data, false);
  assert.equal(JSON.stringify(out).includes('0712'), false);
  assert.equal(out.data.whatsappEnabled, true);
});

test('public profile: the email only appears when the seller chose to show it', async () => {
  const base = { _id: ID, name: 'Demo', role: 'seller', verificationStatus: 'verified' };
  const shown = await withStubs({ user: { ...base, contactPreferences: { showEmail: true } }, profile: PROFILE }, () => call(getPublicSeller, { params: { id: ID } }));
  assert.equal(shown.data.publicEmail, 'shop@example.com');
  const hidden = await withStubs({ user: { ...base, contactPreferences: { showEmail: false } }, profile: PROFILE }, () => call(getPublicSeller, { params: { id: ID } }));
  assert.equal(hidden.data.publicEmail, '');
});

test('public seller listings: no full VIN, flags, moderator notes, promotion details or photo fingerprints', async () => {
  const vehicles = [{
    _id: 'v1', make: 'Toyota', vin: '1HGCM82633A004352', flags: { riskScore: 90 }, moderation: { reason: 'NOTE' },
    promotedUntil: new Date(), promotedAt: new Date(),
    images: [{ url: '/a.webp', sha256: 'SHA', phash: 'PH', storageKey: 'KEY' }],
  }];
  const out = await withStubs({ vehicles }, () => call(getPublicSellerVehicles, { params: { id: ID } }));
  const item = out.data[0];
  for (const key of ['vin', 'flags', 'moderation', 'promotedUntil', 'promotedAt']) {
    assert.equal(key in item, false, `${key} must not be public`);
  }
  assert.ok(item.vinMasked && !item.vinMasked.includes('1HGCM82633A004352'));
  assert.deepEqual(item.images, [{ url: '/a.webp' }]);
  assert.equal(JSON.stringify(out).includes('SHA'), false);
});

// =============================================================
// END OF FILE: backend/tests/publicSeller.test.js
// PROJECT: Rotavo Motors
// =============================================================