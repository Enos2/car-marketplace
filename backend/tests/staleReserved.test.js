// =============================================================
// FILE: backend/tests/staleReserved.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A car stays "reserved" (hidden from search, never expiring) until the seller
//   acts. The dashboard and the weekly email now tell the seller about cars
//   reserved for over 14 days. Counts only; the query is limited to the seller.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const now = new Date('2026-12-24T07:00:00Z');

function world(stale) {
  const calls = [];
  const zero = async () => 0;
  return {
    calls,
    Offer: { countDocuments: zero },
    Inquiry: { countDocuments: zero },
    Vehicle: {
      countDocuments: async (f) => { calls.push(f); return f.status === 'reserved' ? stale : 0; },
      find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }),
    },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
  };
}

test('rule: wording, severity and link', () => {
  const one = rules.buildAttention({ staleReserved: 1 })[0];
  assert.equal(one.code, 'stale_reserved');
  assert.equal(one.severity, 'medium');
  assert.equal(one.text, '1 car has been reserved for over 14 days. Mark it sold or put it back on sale');
  assert.equal(one.link, '/seller/listings?status=reserved');
  assert.match(rules.buildAttention({ staleReserved: 2 })[0].text, /^2 cars have been reserved .* Mark them sold or put them back on sale$/);
  assert.deepEqual(rules.buildAttention({ staleReserved: 0 }), []);
});

test('rule: ordered after viewings to record and before expiring listings', () => {
  const codes = rules.buildAttention({ expiringListings: 1, staleReserved: 1, viewingsToRecord: 1, newEnquiries: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['new_enquiries', 'record_viewings', 'stale_reserved', 'expiring']);
});

test('service: counts this seller\'s cars reserved before the 14 day line', async () => {
  const w = world(3);
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  const item = out.attention.find((i) => i.code === 'stale_reserved');
  assert.equal(item.count, 3);
  const q = w.calls.find((f) => f.status === 'reserved');
  assert.equal(q.seller, 's1');
  assert.equal(q.reservedAt.$lte.getTime(), now.getTime() - 14 * 86400000);
});

test('service: nothing stale means no item', async () => {
  const out = await buildSummary({ ...world(0), sellerId: 's1', now });
  assert.ok(!out.attention.some((i) => i.code === 'stale_reserved'));
});

// =============================================================
// END OF FILE: backend/tests/staleReserved.test.js
// PROJECT: Rotavo Motors
// =============================================================