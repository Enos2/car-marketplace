// =============================================================
// FILE: backend/tests/auctionsNoBids.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard (and Monday email) hints at the seller's own live
//   auctions that started over 24 hours ago and still have no bid, so the
//   seller checks the starting price and the photos. Low priority, a count
//   only, limited to the seller. Without the Auction model nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const now = new Date('2026-12-25T07:00:00Z');

test('rule: low severity, wording, link and order', () => {
  const one = rules.buildAttention({ auctionsNoBids: 1 })[0];
  assert.equal(one.code, 'auctions_no_bids');
  assert.equal(one.severity, 'low');
  assert.equal(one.link, '/auctions');
  assert.match(one.text, /^1 live auction has had no bids for over a day\. Check the starting price and the photos$/);
  assert.match(rules.buildAttention({ auctionsNoBids: 2 })[0].text, /^2 live auctions have had no bids for over a day/);
  assert.deepEqual(rules.buildAttention({ auctionsNoBids: 0 }), []);
  const codes = rules.buildAttention({ draftListings: 1, auctionsNoBids: 1, fewPhotos: 1, quietListings: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['quiet_listings', 'few_photos', 'auctions_no_bids', 'drafts']);
});

function fakes(Auction) {
  const zero = async () => 0;
  return {
    Offer: { countDocuments: zero },
    Inquiry: { countDocuments: zero },
    Vehicle: {
      countDocuments: zero,
      find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }),
    },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    Auction,
    sellerId: 'seller-1',
    now,
  };
}

test('service: counts this seller\'s live auctions with no bid that started over 24 hours ago', async () => {
  const asked = [];
  const out = await buildSummary(fakes({ countDocuments: async (f) => { asked.push(f); return 2; } }));
  assert.equal(out.attention.find((i) => i.code === 'auctions_no_bids').count, 2);
  const q = asked.find((f) => f.status === 'live');
  assert.equal(q.seller, 'seller-1');
  assert.equal(q.bidCount, 0);
  assert.equal(q.startsAt.$lte.getTime(), now.getTime() - 86400000);
  assert.doesNotMatch(JSON.stringify(out.attention), /@|reserve|amount/i);
});

test('service: without the Auction model nothing changes', async () => {
  const out = await buildSummary(fakes(undefined));
  assert.ok(!out.attention.some((i) => i.code === 'auctions_no_bids'));
});

test('the dashboard route, the Monday email and its job pass the Auction model', () => {
  assert.match(read('src/controllers/sellerSummaryController.js'), /sellerId: req\.userId, Auction/);
  assert.match(read('src/services/sellerDigest.js'), /sellerId: s\._id, Auction/);
  assert.match(read('src/jobs/sellerDigestCron.js'), /Review, Message, Auction,/);
});

// =============================================================
// END OF FILE: backend/tests/auctionsNoBids.test.js
// PROJECT: Rotavo Motors
// =============================================================