// =============================================================
// FILE: backend/tests/sellerSummary.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the seller dashboard summary: the attention list (order,
//   wording, zero counts left out), the service (every query is limited
//   to the seller, spend adds up, refunded payments do not count) and
//   the route (needs a sign-in).
//   No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');
const app = require('../src/app');

test('attention: empty when there is nothing to do', () => {
  assert.deepEqual(rules.buildAttention({}), []);
  assert.deepEqual(rules.buildAttention({ pendingOffers: 0, newEnquiries: -3, draftListings: 'x' }), []);
});

test('attention: most urgent first, with the right singular and plural', () => {
  const list = rules.buildAttention({ draftListings: 2, newEnquiries: 1, pendingOffers: 3, refundsDue: 1, expiringListings: 1 });
  assert.deepEqual(list.map((i) => i.code), ['refund_due', 'offers_waiting', 'new_enquiries', 'expiring', 'drafts']);
  assert.deepEqual(list.map((i) => i.severity), ['high', 'high', 'medium', 'medium', 'low']);
  const by = Object.fromEntries(list.map((i) => [i.code, i]));
  assert.match(by.refund_due.text, /^1 payment is being refunded/);
  assert.match(by.offers_waiting.text, /^3 offers are waiting/);
  assert.match(by.new_enquiries.text, /^1 new enquiry has/);
  assert.match(by.expiring.text, /Renew to keep it online/);
  assert.match(by.drafts.text, /^2 drafts are/);
  assert.ok(list.every((i) => i.link.startsWith('/seller/')));
});

// ---------- the service ------------------------------------------------
const now = new Date('2026-12-05T10:00:00Z');
const day = 86400000;

function world({ payments = [] } = {}) {
  const calls = [];
  const count = (name, value = 0) => async (f) => { calls.push({ name, f }); return typeof value === 'function' ? value(f) : value; };
  return {
    calls,
    Offer: { countDocuments: count('offer', (f) => (f.createdAt ? 4 : 2)) },
    Inquiry: { countDocuments: count('inquiry', (f) => (f.createdAt ? 5 : f.status === 'new' ? 3 : 1)) },
    Vehicle: {
      countDocuments: count('vehicle', (f) => (f.status === 'sold' ? 1 : f.status === 'draft' ? 6 : f.promotedUntil && f.promotedUntil.$lte ? 1 : f.promotedUntil ? 2 : 0)),
      find: (f) => { calls.push({ name: 'vehicleFind', f }); return { sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [{ promotedUntil: new Date(now.getTime() + 2 * day + 3600000) }] }; },
    },
    Payment: {
      countDocuments: count('payment', 1),
      find: (f) => { calls.push({ name: 'paymentFind', f }); return { select() { return this; }, limit() { return this; }, lean: async () => payments }; },
    },
  };
}

test('summary: every query is limited to this seller and the numbers are shaped for the page', async () => {
  const w = world({ payments: [
    { amountMinor: 30000, paidAt: new Date(now - 2 * day) },
    { amountMinor: 30000, paidAt: new Date(now - 60 * day) },
  ] });
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  for (const c of w.calls) {
    const owner = c.f.seller !== undefined ? c.f.seller : c.f.user;
    assert.equal(owner, 's1', `${c.name} must be limited to the seller`);
  }
  assert.deepEqual(out.week, { enquiries: 5, offers: 4, sold: 1 });
  assert.equal(out.promotions.running, 2);
  assert.equal(out.promotions.soonestEndsInDays, 3);
  assert.deepEqual(out.spend, { last30DaysKes: 300, totalKes: 600 });
  const codes = out.attention.map((i) => i.code);
  assert.ok(codes.includes('refund_due') && codes.includes('offers_waiting') && codes.includes('drafts'));
});

test('summary: refunded payments are excluded by the query and nothing running gives null', async () => {
  const w = world();
  w.Vehicle.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] });
  const out = await buildSummary({ ...w, sellerId: 's2', now });
  const payFind = w.calls.find((c) => c.name === 'paymentFind');
  assert.equal(payFind.f.refundedAt, null);
  assert.equal(payFind.f.status, 'paid');
  assert.equal(out.promotions.soonestEndsInDays, null);
  assert.deepEqual(out.spend, { last30DaysKes: 0, totalKes: 0 });
});

// ---------- the route --------------------------------------------------
test('app: the summary needs a sign-in', async () => {
  const server = http.createServer(app).listen(0);
  try {
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: server.address().port, path: '/api/sellers/me/summary' }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      }).on('error', reject);
    });
    assert.equal(status, 401);
  } finally {
    server.close();
  }
});

// =============================================================
// END OF FILE: backend/tests/sellerSummary.test.js
// PROJECT: Rotavo Motors
// =============================================================
