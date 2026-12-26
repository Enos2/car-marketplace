// =============================================================
// FILE: backend/tests/fewPhotos.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard (and Monday email) hints at published listings with
//   fewer than 5 photos, so the seller adds more. Low priority, counts only,
//   limited to the seller.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const now = new Date('2026-12-25T07:00:00Z');

test('rule: low severity, wording, link and order', () => {
  const one = rules.buildAttention({ fewPhotos: 1 })[0];
  assert.equal(one.code, 'few_photos');
  assert.equal(one.severity, 'low');
  assert.equal(one.link, '/seller/listings?status=published');
  assert.match(one.text, /^1 listing has fewer than 5 photos\. Add more so buyers can see the car properly$/);
  assert.match(rules.buildAttention({ fewPhotos: 4 })[0].text, /^4 listings have fewer than 5 photos\. Add more so buyers can see the cars properly$/);
  assert.deepEqual(rules.buildAttention({ fewPhotos: 0 }), []);
  const codes = rules.buildAttention({ draftListings: 1, fewPhotos: 1, quietListings: 1, newEnquiries: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['new_enquiries', 'quiet_listings', 'few_photos', 'drafts']);
});

test('service: counts this seller\'s published listings with fewer than 5 photos', async () => {
  const asked = [];
  const zero = async () => 0;
  const out = await buildSummary({
    Offer: { countDocuments: zero },
    Inquiry: { countDocuments: zero },
    Vehicle: {
      countDocuments: async (f) => { asked.push(f); return f['images.4'] ? 3 : 0; },
      find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }),
    },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    sellerId: 'seller-1',
    now,
  });
  assert.equal(out.attention.find((i) => i.code === 'few_photos').count, 3);
  const q = asked.find((f) => f['images.4']);
  assert.equal(q.seller, 'seller-1');
  assert.equal(q.status, 'published');
  assert.deepEqual(q['images.4'], { $exists: false });
  assert.doesNotMatch(JSON.stringify(out.attention), /@|vin|"make"/i);
});

// =============================================================
// END OF FILE: backend/tests/fewPhotos.test.js
// PROJECT: Rotavo Motors
// =============================================================