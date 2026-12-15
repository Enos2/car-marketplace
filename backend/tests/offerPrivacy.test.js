// =============================================================
// FILE: backend/tests/offerPrivacy.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks what an offer shows about the car and the other person: the
//   car's photos never include the fraud fingerprints or storage keys,
//   the buyer sees only the seller's name (and the seller only the
//   buyer's), and email addresses and phone numbers never appear.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { shape } = require('../src/controllers/offerController');

function offer(extra = {}) {
  return {
    _id: 'o1', status: 'open', amount: 100, currency: 'KES', listPrice: 120, message: 'Hi',
    vehicle: { _id: 'v1', make: 'Toyota', images: [{ url: '/a.webp', sha256: 'SHA', phash: 'PH', storageKey: 'SK' }] },
    buyer: { _id: 'b1', name: 'Jane', email: 'jane@example.com', phone: '0712 000 000' },
    seller: { _id: 's1', name: 'Sam', email: 'sam@example.com', phone: '0733 000 000' },
    ...extra,
  };
}

test('shape: photos keep their addresses but lose fingerprints and storage keys', () => {
  const out = shape(offer(), 'buyer');
  assert.deepEqual(out.vehicle.images, [{ url: '/a.webp' }]);
  const text = JSON.stringify(out);
  for (const secret of ['SHA', 'PH"', 'SK"']) assert.equal(text.includes(secret), false, secret);
});

test('shape: the other side shows only a name, never an email or phone number', () => {
  const asBuyer = shape(offer(), 'buyer');
  assert.deepEqual(asBuyer.seller, { _id: 's1', name: 'Sam' });
  assert.equal(asBuyer.buyer, undefined);
  const asSeller = shape(offer(), 'seller');
  assert.deepEqual(asSeller.buyer, { _id: 'b1', name: 'Jane' });
  for (const out of [asBuyer, asSeller]) {
    const text = JSON.stringify(out);
    for (const secret of ['example.com', '0712', '0733']) assert.equal(text.includes(secret), false, secret);
  }
});

test('shape: an unpopulated vehicle id, or a car without photos, still works', () => {
  assert.deepEqual(shape(offer({ vehicle: 'v1' }), 'buyer').vehicle, { _id: 'v1' });
  assert.deepEqual(shape(offer({ vehicle: { _id: 'v1', make: 'X' } }), 'buyer').vehicle, { _id: 'v1', make: 'X' });
});

// =============================================================
// END OF FILE: backend/tests/offerPrivacy.test.js
// PROJECT: Rotavo Motors
// =============================================================