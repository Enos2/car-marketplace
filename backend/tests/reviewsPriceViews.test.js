// =============================================================
// FILE: backend/tests/reviewsPriceViews.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for three features, without a database:
//     - seller reviews (rules, eligibility, summary, routes)
//     - price history and market insight
//     - once-a-day view counting
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const reviews = require('../src/services/reviewService');
const price = require('../src/services/priceInsightService');
const views = require('../src/services/viewTrackingService');
const app = require('../src/app');

// ---------- reviews -------------------------------------------------

test('cleanReview: whole stars 1-5, tidy comment', () => {
  assert.deepEqual(reviews.cleanReview({ rating: 5, comment: '  Great\u0000 seller ' }), { rating: 5, comment: 'Great seller' });
  assert.deepEqual(reviews.cleanReview({ rating: '4' }), { rating: 4, comment: '' });
});

test('cleanReview: rejects bad ratings and comments', () => {
  for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: 'x' }, {}, null, { rating: { $gt: 0 } }]) {
    assert.throws(() => reviews.cleanReview(bad), (e) => e.status === 400);
  }
  assert.throws(() => reviews.cleanReview({ rating: 5, comment: 42 }), (e) => e.status === 400);
  assert.throws(() => reviews.cleanReview({ rating: 5, comment: 'a'.repeat(1001) }), (e) => e.status === 400);
});

test('cleanReply: 1 to 1000 characters of text', () => {
  assert.equal(reviews.cleanReply(' Thanks! '), 'Thanks!');
  for (const bad of ['', '   ', undefined, 5, 'a'.repeat(1001)]) assert.throws(() => reviews.cleanReply(bad), (e) => e.status === 400);
});

test('summarize: average to 1 decimal, distribution, ignores junk, empty is safe', () => {
  const s = reviews.summarize([{ rating: 5 }, { rating: 4 }, { rating: 4 }, { rating: 9 }, {}, null]);
  assert.deepEqual(s, { count: 3, average: 4.3, distribution: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 } });
  assert.deepEqual(reviews.summarize([]), { count: 0, average: null, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
});

test('displayName: first name and last initial only', () => {
  assert.equal(reviews.displayName('Jane Wanjiru'), 'Jane W.');
  assert.equal(reviews.displayName('  jane   mary wanjiru '), 'jane W.');
  assert.equal(reviews.displayName('Madonna'), 'Madonna');
  assert.equal(reviews.displayName(''), 'Buyer');
  assert.equal(reviews.displayName(undefined), 'Buyer');
});

test('hasInteraction: completed viewing, or a conversation the seller wrote in, else nothing', async () => {
  const mk = ({ viewing = false, threads = [], sellerMsg = false }) => ({
    Viewing: { exists: async () => viewing },
    Inquiry: { find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => threads }) },
    Message: { exists: async () => sellerMsg },
  });
  assert.equal(await reviews.hasInteraction('b', 's', mk({ viewing: true })), 'viewing');
  assert.equal(await reviews.hasInteraction('b', 's', mk({ threads: [{ _id: 1 }], sellerMsg: true })), 'conversation');
  assert.equal(await reviews.hasInteraction('b', 's', mk({ threads: [{ _id: 1 }], sellerMsg: false })), null); // seller never answered
  assert.equal(await reviews.hasInteraction('b', 's', mk({})), null);
});

// ---------- price history & insight -----------------------------------

const T0 = new Date('2026-11-01T00:00:00Z');
const T1 = new Date('2026-11-20T00:00:00Z');

test('nextHistory: first change records the old price too; same price changes nothing', () => {
  const h = price.nextHistory([], { priceAmount: 1000, priceCurrency: 'KES', at: T0 }, { priceAmount: 900, priceCurrency: 'KES' }, T1);
  assert.deepEqual(h.map((x) => x.amount), [1000, 900]);
  assert.equal(h[0].at, T0);
  assert.deepEqual(price.nextHistory(h, { priceAmount: 900, priceCurrency: 'KES' }, { priceAmount: 900, priceCurrency: 'KES' }, T1), h);
  assert.deepEqual(price.nextHistory(undefined, { priceAmount: 5, priceCurrency: 'KES' }, { priceAmount: 5, priceCurrency: 'KES' }), []);
});

test('nextHistory: keeps only the latest 20 entries', () => {
  let h = [];
  for (let i = 0; i < 40; i += 1) {
    h = price.nextHistory(h, { priceAmount: 1000 + i, priceCurrency: 'KES' }, { priceAmount: 1001 + i, priceCurrency: 'KES' }, T1);
  }
  assert.equal(h.length, price.MAX_HISTORY);
  assert.equal(h[h.length - 1].amount, 1040);
});

test('historySummary: number of changes and percent change', () => {
  const s = price.historySummary([{ amount: 1000 }, { amount: 950 }, { amount: 900 }]);
  assert.deepEqual(s, { changes: 2, firstAmount: 1000, currentAmount: 900, changePercent: -10 });
  assert.equal(price.historySummary([]).changes, 0);
});

const car = { priceAmount: 1000000, priceCurrency: 'KES' };
const comps = (...p) => p.map((priceAmount) => ({ priceAmount, priceCurrency: 'KES' }));

test('buildInsight: below, fair, above market against the median', () => {
  const c = comps(1000000, 1100000, 1200000, 1300000, 1400000); // median 1.2M
  const below = price.buildInsight({ ...car, priceAmount: 900000 }, c);
  assert.equal(below.verdict, 'below_market');
  assert.equal(below.median, 1200000);
  assert.equal(below.diffPercent, -25);
  assert.equal(price.buildInsight({ ...car, priceAmount: 1230000 }, c).verdict, 'fair');
  assert.equal(price.buildInsight({ ...car, priceAmount: 1600000 }, c).verdict, 'above_market');
  assert.equal(below.low, 1000000);
  assert.equal(below.high, 1400000);
});

test('buildInsight: too few comparables, other currencies and zero prices are not used', () => {
  assert.deepEqual(price.buildInsight(car, comps(1, 2)), { available: false, reason: 'not_enough_data', comparables: 2 });
  const mixed = [...comps(1100000, 1200000), { priceAmount: 5000, priceCurrency: 'USD' }, { priceAmount: 0, priceCurrency: 'KES' }];
  assert.equal(price.buildInsight(car, mixed).available, false);
  assert.equal(price.buildInsight(car, undefined).available, false);
});

// ---------- view counting ----------------------------------------------

test('isBot: search engines, previews and missing user agents are bots', () => {
  for (const ua of ['Googlebot/2.1', 'WhatsApp/2.23', 'curl/8.0', 'facebookexternalhit/1.1', '', undefined]) assert.equal(views.isBot(ua), true, String(ua));
  assert.equal(views.isBot('Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36'), false);
});

test('viewKey: stable for the same visitor and day, different otherwise, no raw data inside', () => {
  const k = views.viewKey('v1', '1.2.3.4', 'UA', '2026-11-28', 'secret');
  assert.equal(k, views.viewKey('v1', '1.2.3.4', 'UA', '2026-11-28', 'secret'));
  assert.notEqual(k, views.viewKey('v1', '1.2.3.4', 'UA', '2026-11-29', 'secret'));
  assert.notEqual(k, views.viewKey('v2', '1.2.3.4', 'UA', '2026-11-28', 'secret'));
  assert.notEqual(k, views.viewKey('v1', '1.2.3.5', 'UA', '2026-11-28', 'secret'));
  assert.ok(!k.includes('1.2.3.4'));
});

test('shouldCount: first view counts, repeat same day does not, seller and bots never', async () => {
  const seen = new Set();
  const ViewMark = { create: async ({ key }) => { if (seen.has(key)) { const e = new Error('dup'); e.code = 11000; throw e; } seen.add(key); } };
  const base = { vehicleId: 'v1', sellerId: 's1', ip: '1.1.1.1', userAgent: 'Mozilla/5.0 Chrome', secret: 'x', ViewMark, now: new Date('2026-11-28T10:00:00Z') };
  assert.equal(await views.shouldCount(base), true);
  assert.equal(await views.shouldCount(base), false);
  assert.equal(await views.shouldCount({ ...base, now: new Date('2026-11-29T10:00:00Z') }), true);
  assert.equal(await views.shouldCount({ ...base, ip: '2.2.2.2', viewerId: 's1' }), false);
  assert.equal(await views.shouldCount({ ...base, ip: '3.3.3.3', userAgent: 'Googlebot' }), false);
});

test('shouldCount: a storage failure never counts and never throws', async () => {
  const ViewMark = { create: async () => { throw new Error('db down'); } };
  assert.equal(await views.shouldCount({ vehicleId: 'v', ip: 'i', userAgent: 'Mozilla', secret: 's', ViewMark }), false);
});

// ---------- routes on the real app --------------------------------------

function call(method, path) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const req = http.request({ port: server.address().port, path, method }, (res) => {
        res.resume();
        res.on('end', () => { server.close(); resolve(res.statusCode); });
      });
      req.on('error', (e) => { server.close(); reject(e); });
      req.end();
    });
  });
}

test('routes: bad ids are 400; review writes need sign-in; admin review action needs an admin', async () => {
  const id = '507f1f77bcf86cd799439011';
  assert.equal(await call('GET', '/api/reviews/seller/not-an-id'), 400);
  assert.equal(await call('GET', '/api/vehicles/not-an-id/market'), 400);
  assert.equal(await call('GET', '/api/vehicles/not-an-id/price-history'), 400);
  assert.ok([401, 403].includes(await call('POST', `/api/reviews/seller/${id}`)));
  assert.ok([401, 403].includes(await call('PATCH', `/api/reviews/${id}`)));
  assert.ok([401, 403].includes(await call('DELETE', `/api/reviews/${id}`)));
  assert.ok([401, 403].includes(await call('PATCH', `/api/admin/reviews/${id}`)));
});

// =============================================================
// END OF FILE: backend/tests/reviewsPriceViews.test.js
// PROJECT: Rotavo Motors
// =============================================================
