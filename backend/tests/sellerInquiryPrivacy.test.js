// =============================================================
// FILE: backend/tests/sellerInquiryPrivacy.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards what a seller gets back about an enquiry (inbox list, status
//   update and the dashboard's recent enquiries): never the anti-spam data
//   (hashed IP address, browser name) and never the car's photo
//   fingerprints or storage keys. The buyer's own contact details and the
//   message stay, because the seller needs them to reply.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { forSeller } = require('../src/controllers/inquiryController')._internal;

const IMG = { url: '/a.webp', isPrimary: true, sha256: 'SHA', phash: 'PH', storageKey: 'KEY' };

function enquiry() {
  return {
    _id: 'i1', name: 'Jane', email: 'jane@example.com', phone: '0712 000 000', message: 'Is it available?',
    status: 'new', meta: { ipHash: 'IPHASH', userAgent: 'AGENT' },
    vehicle: { _id: 'v1', make: 'Toyota', images: [IMG] },
  };
}

test('forSeller: removes the anti-spam data but keeps what the seller needs to reply', () => {
  const out = forSeller(enquiry());
  assert.equal('meta' in out, false);
  assert.equal(out.email, 'jane@example.com');
  assert.equal(out.phone, '0712 000 000');
  assert.equal(out.message, 'Is it available?');
});

test('forSeller: photos keep their addresses but lose fingerprints and storage keys', () => {
  const out = forSeller(enquiry());
  assert.deepEqual(out.vehicle.images, [{ url: '/a.webp', isPrimary: true }]);
  const text = JSON.stringify(out);
  for (const secret of ['IPHASH', 'AGENT', 'SHA', 'PH"', 'KEY']) assert.equal(text.includes(secret), false, secret);
});

test('forSeller: works on database-style documents and on an unpopulated vehicle id', () => {
  const doc = { toObject: () => ({ ...enquiry(), vehicle: 'v1' }) };
  const out = forSeller(doc);
  assert.equal(out.vehicle, 'v1');
  assert.equal('meta' in out, false);
});

// =============================================================
// END OF FILE: backend/tests/sellerInquiryPrivacy.test.js
// PROJECT: Rotavo Motors
// =============================================================