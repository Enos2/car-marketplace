// =============================================================
// FILE: backend/tests/expiringOffers.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard (and Monday email) warns about pending offers that
//   run out within the next 24 hours, so the seller answers in time. It is a
//   high-priority item next to "offers waiting". Counts only, limited to the
//   seller; no buyer, car or amount.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const now = new Date('2026-12-25T07:00:00Z');

test('rule: high severity, wording, link and order', () => {
  const one = rules.buildAttention({ expiringOffers: 1 })[0];
  assert.equal(one.code, 'offers_expiring');
  assert.equal(one.severity, 'high');
  assert.equal(one.link, '/seller/offers');
  assert.match(one.text, /^1 offer expires within 24 hours\. Answer it before it runs out$/);
  assert.match(rules.buildAttention({ expiringOffers: 3 })[0].text, /^3 offers expire within 24 hours\. Answer them before they run out$/);
  assert.deepEqual(rules.buildAttention({ expiringOffers: 0 }), []);
});

test('rule: it comes right after offers waiting and before follow-ups and enquiries', () => {
  const codes = rules.buildAttention({ newEnquiries: 1, dueFollowUps: 1, expiringOffers: 1, pendingOffers: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['offers_waiting', 'offers_expiring', 'followups_due', 'new_enquiries']);
});

test('service: counts this seller\'s pending offers that expire in the next 24 hours', async () => {
  const asked = [];
  const zero = async () => 0;
  const sellerId = 'seller-1';
  const out = await buildSummary({
    Offer: { countDocuments: async (f) => { asked.push(f); return f.expiresAt && f.expiresAt.$lte ? 2 : 0; } },
    Inquiry: { countDocuments: zero },
    Vehicle: {
      countDocuments: zero,
      find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }),
    },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    sellerId,
    now,
  });
  const item = out.attention.find((i) => i.code === 'offers_expiring');
  assert.equal(item.count, 2);
  const q = asked.find((f) => f.expiresAt && f.expiresAt.$lte);
  assert.equal(q.seller, sellerId);
  assert.equal(q.status, 'pending');
  assert.equal(q.expiresAt.$gt.getTime(), now.getTime());
  assert.equal(q.expiresAt.$lte.getTime(), now.getTime() + 86400000);
  assert.doesNotMatch(JSON.stringify(out.attention), /@|amount|buyer/i);
});

// =============================================================
// END OF FILE: backend/tests/expiringOffers.test.js
// PROJECT: Rotavo Motors
// =============================================================