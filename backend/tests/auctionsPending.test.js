// =============================================================
// FILE: backend/tests/auctionsPending.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard (and Monday email) tells a seller when their own
//   auctions have waited over 24 hours for approval, so nothing sits
//   forgotten. Medium priority, a count only, limited to the seller.
//   Without the Auction model nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const now = new Date('2026-12-25T07:00:00Z');

test('rule: medium severity, wording, link and order', () => {
  const one = rules.buildAttention({ auctionsPending: 1 })[0];
  assert.equal(one.code, 'auctions_pending');
  assert.equal(one.severity, 'medium');
  assert.equal(one.link, '/auctions');
  assert.match(one.text, /^1 auction has been waiting for approval for over a day\./);
  assert.match(rules.buildAttention({ auctionsPending: 3 })[0].text, /^3 auctions have been waiting for approval/);
  assert.deepEqual(rules.buildAttention({ auctionsPending: 0 }), []);
  const codes = rules.buildAttention({ unrepliedReviews: 1, auctionsPending: 1, offersWaiting: 0, pendingOffers: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['offers_waiting', 'auctions_pending', 'unreplied_reviews']);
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

test('service: counts this seller\'s pending auctions untouched for over 24 hours', async () => {
  const asked = [];
  const out = await buildSummary(fakes({ countDocuments: async (f) => { asked.push(f); return f.status === 'pending' ? 2 : 0; } }));
  assert.equal(out.attention.find((i) => i.code === 'auctions_pending').count, 2);
  const q = asked.find((f) => f.status === 'pending');
  assert.equal(q.seller, 'seller-1');
  assert.equal(q.updatedAt.$lte.getTime(), now.getTime() - 86400000);
  assert.doesNotMatch(JSON.stringify(out.attention), /@|reserve|amount/i);
});

test('service: without the Auction model nothing changes', async () => {
  const out = await buildSummary(fakes(undefined));
  assert.ok(!out.attention.some((i) => i.code === 'auctions_pending'));
});

// =============================================================
// END OF FILE: backend/tests/auctionsPending.test.js
// PROJECT: Rotavo Motors
// =============================================================