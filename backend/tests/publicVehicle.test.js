// =============================================================
// FILE: backend/tests/publicVehicle.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards what the public (and the seller) can see of a listing:
//   - toPublic never returns fraud flags, moderator notes, the full VIN,
//     promotion bookkeeping, reminder timestamps or photo fingerprints / storage keys.
//   - forOwner never returns the fraud flags or photo fingerprints.
//   - Every field of the Vehicle model is either public-safe or was
//     looked at by a person: adding a field whose name suggests contact
//     details, secrets or hashes makes this test fail until it is
//     reviewed and added to REVIEWED below.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const Vehicle = require('../src/models/Vehicle');
const { toPublic, forOwner } = require('../src/controllers/vehicleController')._internal;

// Build an object that has EVERY top-level field of the model filled in.
function fullListing() {
  const doc = {};
  for (const p of Object.keys(Vehicle.schema.paths)) {
    doc[p.split('.')[0]] = 'MARKER';
  }
  doc.images = [{ url: '/a.webp', sha256: 'SHA', phash: 'PH', storageKey: 'KEY', alt: 'x' }];
  doc.vin = '1HGCM82633A004352';
  return doc;
}

test('toPublic: removes fraud flags, moderator notes, promotion and reminder bookkeeping and the full VIN', () => {
  const out = toPublic(fullListing());
  for (const key of ['flags', 'moderation', 'promotedUntil', 'promotedAt', 'expiryReminderSentAt', 'promoReminderSentAt', 'vin']) {
    assert.equal(key in out, false, `${key} must not be public`);
  }
  assert.ok(out.vinMasked && !out.vinMasked.includes('1HGCM82633A004352'));
});

test('toPublic: photos lose fingerprints and storage keys but keep the address', () => {
  const out = toPublic(fullListing());
  assert.deepEqual(out.images, [{ url: '/a.webp', alt: 'x' }]);
});

test('forOwner: sellers never get the flags or photo fingerprints', () => {
  const out = forOwner(fullListing());
  assert.equal('flags' in out, false);
  assert.deepEqual(out.images, [{ url: '/a.webp', alt: 'x' }]);
});

test('no risk score or flag text leaks in the JSON of either view', () => {
  const doc = fullListing();
  doc.flags = { riskScore: 87, riskLevel: 'high', riskReasons: [{ code: 'X', message: 'SECRETREASON' }] };
  for (const out of [toPublic(doc), forOwner(doc)]) {
    const text = JSON.stringify(out);
    assert.equal(text.includes('SECRETREASON'), false);
    assert.equal(text.includes('riskScore'), false);
  }
});

// Field names that suggest private data. If one appears in the model,
// somebody must decide it is safe to publish and add it here.
const SENSITIVE_NAME = /(email|phone|password|hash|token|secret|sha256|storagekey|ipaddress)/i;
const REVIEWED = [];

test('model: no unreviewed field with a private-sounding name', () => {
  const paths = Object.keys(Vehicle.schema.paths).filter((p) => SENSITIVE_NAME.test(p));
  const unreviewed = paths.filter((p) => !REVIEWED.includes(p));
  assert.deepEqual(unreviewed, [], `Review these fields before publishing them: ${unreviewed.join(', ')}`);
});

// =============================================================
// END OF FILE: backend/tests/publicVehicle.test.js
// PROJECT: Rotavo Motors
// =============================================================