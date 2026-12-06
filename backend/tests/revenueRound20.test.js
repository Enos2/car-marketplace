// =============================================================
// FILE: backend/tests/revenueRound20.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the admin revenue report: totals, refunds and money still
//   owed back, a zero-filled per-day series, Kenyan (UTC+3) day
//   boundaries, the window limit, the controller's query and the route
//   (needs an administrator).
//   No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { buildRevenue, clampDays, eatDay } = require('../src/services/revenueRules');
const Payment = require('../src/models/Payment');
const { getRevenue } = require('../src/controllers/adminRevenueController');
const app = require('../src/app');

const now = new Date('2026-12-05T10:00:00Z');
const hour = 3600000;
const day = 86400000;

test('days: clamped to 1..365, junk becomes 30', () => {
  assert.equal(clampDays(0), 1);
  assert.equal(clampDays(9999), 365);
  assert.equal(clampDays('abc'), 30);
  assert.equal(clampDays('7'), 7);
  assert.equal(clampDays(7.9), 7);
});

test('eatDay: a late evening Kenyan payment counts for its own day', () => {
  assert.equal(eatDay(new Date('2026-12-04T20:59:00Z')), '2026-12-04'); // 23:59 in Nairobi
  assert.equal(eatDay(new Date('2026-12-04T21:00:00Z')), '2026-12-05'); // midnight in Nairobi
});

test('revenue: totals, refunds, money owed back and the average', () => {
  const rows = [
    { amountMinor: 30000, paidAt: new Date(now - hour), activation: 'activated' },
    { amountMinor: 30000, paidAt: new Date(now - 2 * day), activation: 'activated', refundedAt: new Date(now - day) },
    { amountMinor: 50000, paidAt: new Date(now - 3 * day), activation: 'not_applied', refundedAt: null },
    { amountMinor: 30000, paidAt: new Date(now - 4 * day), activation: 'not_applied', refundedAt: new Date(now - 3 * day) },
  ];
  const r = buildRevenue({ rows, now, days: 7 });
  assert.equal(r.gross, 1400);
  assert.equal(r.refunded, 600);
  assert.equal(r.net, 800);
  assert.equal(r.count, 4);
  assert.equal(r.averageKes, 350);
  assert.deepEqual(r.toRefund, { count: 1, amountKes: 500 });
});

test('revenue: one entry per day, zero-filled, oldest first, ignoring payments outside the window', () => {
  const rows = [
    { amountMinor: 30000, paidAt: new Date(now - hour) },
    { amountMinor: 30000, paidAt: new Date(now - 20 * day) }, // outside a 7 day window
  ];
  const r = buildRevenue({ rows, now, days: 7 });
  assert.equal(r.byDay.length, 7);
  assert.equal(r.byDay[0].date, '2026-11-29');
  assert.equal(r.byDay[6].date, '2026-12-05');
  assert.deepEqual(r.byDay[6], { date: '2026-12-05', amountKes: 300, count: 1 });
  assert.equal(r.byDay.filter((d) => d.count === 0).length, 6);
  assert.equal(r.gross, 300);
  assert.equal(r.count, 1);
});

test('revenue: empty and bad rows are safe', () => {
  const r = buildRevenue({ rows: [null, {}, { amountMinor: 'x', paidAt: now }], now, days: 3 });
  assert.equal(r.count, 1);
  assert.equal(r.gross, 0);
  assert.equal(buildRevenue({ rows: undefined, now, days: 2 }).count, 0);
  assert.equal(buildRevenue({ rows: [], now, days: 2 }).averageKes, 0);
});

test('controller: reads only paid payments in the window and reports the cap', async () => {
  let seen;
  const original = Payment.find;
  Payment.find = (f) => {
    seen = f;
    return { select() { return this; }, sort() { return this; }, limit() { return this; }, lean: async () => [{ amountMinor: 30000, paidAt: new Date() }] };
  };
  try {
    const out = await new Promise((resolve, reject) => {
      getRevenue({ query: { days: '7' } }, { json: resolve }, reject);
    });
    assert.equal(seen.status, 'paid');
    assert.ok(seen.paidAt.$gte instanceof Date);
    assert.equal(out.currency, 'KES');
    assert.equal(out.data.days, 7);
    assert.equal(out.data.truncated, false);
    assert.equal(out.data.gross, 300);
  } finally {
    Payment.find = original;
  }
});

test('app: the revenue report needs a sign-in', async () => {
  const server = http.createServer(app).listen(0);
  try {
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: server.address().port, path: '/api/admin/revenue?days=30' }, (res) => {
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
// END OF FILE: backend/tests/revenueRound20.test.js
// PROJECT: Rotavo Motors
// =============================================================
