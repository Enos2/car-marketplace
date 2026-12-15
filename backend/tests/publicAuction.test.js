// =============================================================
// FILE: backend/tests/publicAuction.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks that auction responses (list, detail and the seller's own
//   list all use serialize()) never carry the car's photo fingerprints
//   (sha256, phash) or the internal storage key, still carry the photo
//   addresses the pages need, and never include the reserve price or the
//   current bidder.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { serialize, publicVehicle } = require('../src/controllers/auctionController')._internal;

const IMG = { url: '/a.webp', thumbUrl: '/t.webp', isPrimary: true, order: 0, sha256: 'SHA', phash: 'PH', storageKey: 'KEY' };

function auction(extra = {}) {
  return {
    _id: 'a1', title: 'T', currency: 'KES', startingBidMinor: 100, minIncrementMinor: 10, buyNowMinor: 0,
    currentBidMinor: 100, bidCount: 0, status: 'live', startsAt: 1, endsAt: 2,
    reserveMinor: 999999, currentBidder: 'SECRETBIDDER',
    vehicle: { _id: 'v1', make: 'Toyota', images: [IMG] }, seller: { _id: 's1', name: 'Seller' },
    ...extra,
  };
}

test('serialize: photos keep their addresses but lose fingerprints and storage keys', () => {
  const out = serialize(auction());
  assert.deepEqual(out.vehicle.images, [{ url: '/a.webp', thumbUrl: '/t.webp', isPrimary: true, order: 0 }]);
  const text = JSON.stringify(out);
  for (const secret of ['SHA', 'PH"', 'KEY']) assert.equal(text.includes(secret), false, secret);
});

test('serialize: never carries the reserve price or the current bidder', () => {
  const text = JSON.stringify(serialize(auction()));
  assert.equal(text.includes('reserveMinor'), false);
  assert.equal(text.includes('SECRETBIDDER'), false);
});

test('publicVehicle: an unpopulated vehicle id, null or a car without photos passes through', () => {
  assert.equal(publicVehicle('abc123'), 'abc123');
  assert.equal(publicVehicle(null), null);
  assert.deepEqual(publicVehicle({ make: 'X' }), { make: 'X' });
});

// =============================================================
// END OF FILE: backend/tests/publicAuction.test.js
// PROJECT: Rotavo Motors
// =============================================================