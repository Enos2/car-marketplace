// =============================================================
// FILE: backend/tests/quietListings.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard (and Monday email) hints at published listings that
//   have been online over a week with almost no views, so the seller checks the
//   photos and the price. Counts only, limited to the seller.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const now = new Date('2026-12-25T07:00:00Z');

function world(quiet) {
  const queries = [];
  const zero = async () => 0;
  return {
    queries,
    Offer: { countDocuments: zero },
    Inquiry: { countDocuments: zero },
    Vehicle: {
      countDocuments: async (f) => { queries.push(f); return f['stats.views'] ? quiet : 0; },
      find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }),
    },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
  };
}

test('rule: low severity, wording, link, sits above drafts', () => {
  const one = rules.buildAttention({ quietListings: 1 })[0];
  assert.equal(one.code, 'quiet_listings');
  assert.equal(one.severity, 'low');
  assert.equal(one.text, '1 listing has had almost no views in a week. Check its photos and price');
  assert.equal(one.link, '/seller/listings?status=published');
  assert.equal(rules.buildAttention({ quietListings: 3 })[0].text, '3 listings have had almost no views in a week. Check their photos and price');
  assert.deepEqual(rules.buildAttention({ quietListings: 0 }), []);
  assert.deepEqual(rules.buildAttention({ draftListings: 1, quietListings: 1 }).map((i) => i.code), ['quiet_listings', 'drafts']);
});

test('service: counts this seller\'s published listings older than 7 days with 2 views or fewer', async () => {
  const w = world(4);
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.equal(out.attention.find((i) => i.code === 'quiet_listings').count, 4);
  const q = w.queries.find((f) => f['stats.views']);
  assert.equal(q.seller, 's1');
  assert.equal(q.status, 'published');
  assert.equal(q.publishedAt.$lte.getTime(), now.getTime() - 7 * 86400000);
  assert.deepEqual(q['stats.views'], { $lte: 2 });
});

test('service: no quiet listings means no line', async () => {
  const out = await buildSummary({ ...world(0), sellerId: 's1', now });
  assert.ok(!out.attention.some((i) => i.code === 'quiet_listings'));
});

// =============================================================
// END OF FILE: backend/tests/quietListings.test.js
// PROJECT: Rotavo Motors
// =============================================================