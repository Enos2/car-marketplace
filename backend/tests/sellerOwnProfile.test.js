// =============================================================
// FILE: backend/tests/sellerOwnProfile.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks that a seller's own profile (read and update) never carries
//   the private verification record: the administrators' review notes, who
//   reviewed it, the documents and the ID details. The profile fields the
//   settings page uses stay, together with the seller's sharing choices.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const SellerProfile = require('../src/models/SellerProfile');
const { getMyProfile, updateMyProfile, _internal } = require('../src/controllers/sellerController');

const PROFILE = {
  _id: 'p1', user: 'u1', sellerType: 'dealer', businessName: 'Demo Motors', about: 'Hi',
  publicPhone: '0712 000 000',
  verification: {
    legalName: 'Jane Doe', notes: 'ADMINNOTE', reviewedBy: 'ADMINID', documents: ['DOC'], nationalIdLast3: '123',
  },
};

function call(handler, req) {
  return new Promise((resolve, reject) => {
    handler({ userId: 'u1', body: {}, ...req }, { json: resolve, set() {} }, reject);
  });
}

test('ownProfile: drops the verification record and keeps everything else', () => {
  const out = _internal.ownProfile(PROFILE);
  assert.equal('verification' in out, false);
  assert.equal(out.businessName, 'Demo Motors');
  assert.equal(out.publicPhone, '0712 000 000');
  assert.equal(_internal.ownProfile(null), null);
});

test('GET own profile: no verification record, sharing choices still included', async () => {
  const saved = { p: SellerProfile.findOne, u: User.findById };
  SellerProfile.findOne = () => ({ lean: async () => PROFILE });
  User.findById = () => ({ select: () => ({ lean: async () => ({ contactPreferences: { showEmail: true } }) }) });
  try {
    const out = await call(getMyProfile, {});
    assert.equal('verification' in out.data, false);
    assert.equal(JSON.stringify(out).includes('ADMINNOTE'), false);
    assert.deepEqual(out.data.contactPreferences, { showEmail: true });
    assert.equal(out.data.sellerType, 'dealer');
  } finally { SellerProfile.findOne = saved.p; User.findById = saved.u; }
});

test('PATCH own profile: the response has no verification record either', async () => {
  const saved = SellerProfile.findOneAndUpdate;
  SellerProfile.findOneAndUpdate = async () => ({ toObject: () => ({ ...PROFILE, about: 'New' }) });
  try {
    const out = await call(updateMyProfile, { body: { about: 'New' } });
    assert.equal('verification' in out.data, false);
    assert.equal(out.data.about, 'New');
  } finally { SellerProfile.findOneAndUpdate = saved; }
});

// =============================================================
// END OF FILE: backend/tests/sellerOwnProfile.test.js
// PROJECT: Rotavo Motors
// =============================================================