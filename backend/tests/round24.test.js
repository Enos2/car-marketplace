// =============================================================
// FILE: backend/tests/round24.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the revenue CSV download (escaping, shape, audit, headers,
//   admin-only access) and the recently viewed endpoint (id parsing, order,
//   gone ids, no private fields). No database: fake models and the real app.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildRevenueCsv, cell } = require('../src/services/revenueCsv');
const { buildRevenue } = require('../src/services/revenueRules');
const revCtl = require('../src/controllers/adminRevenueController');
const recent = require('../src/controllers/recentVehiclesController');
const Payment = require('../src/models/Payment');
const Vehicle = require('../src/models/Vehicle');
const audit = require('../src/services/auditService');
const app = require('../src/app');

const NOW = new Date('2026-12-06T10:00:00Z');

// ---- CSV ----------------------------------------------------------------
test('cell escapes quotes, commas, line breaks and formula starts', () => {
  assert.equal(cell('plain'), 'plain');
  assert.equal(cell('a,b'), '"a,b"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(cell('@cmd'), "'@cmd");
  assert.equal(cell('-5+3'), "'-5+3");
  assert.equal(cell(null), '');
  assert.equal(cell(12), '12');
});

test('revenue CSV: one row per day, totals, CRLF and BOM', () => {
  const report = buildRevenue({
    rows: [
      { amountMinor: 50000, paidAt: new Date('2026-12-06T08:00:00Z'), refundedAt: null, activation: 'applied' },
      { amountMinor: 50000, paidAt: new Date('2026-12-05T08:00:00Z'), refundedAt: new Date(), activation: 'applied' },
    ],
    now: NOW,
    days: 3,
  });
  const csv = buildRevenueCsv(report);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'Date,Payments,Amount (KES)');
  assert.equal(lines.slice(1, 4).length, 3);
  assert.deepEqual(lines.slice(1, 4).map((l) => l.split(',')[0]), ['2026-12-04', '2026-12-05', '2026-12-06']);
  assert.ok(lines.includes('Received,2,1000'));
  assert.ok(lines.includes('Refunded,,500'));
  assert.ok(lines.includes('Net,,500'));
  assert.ok(csv.endsWith('\r\n'));
});

test('export endpoint sets download headers and writes an audit entry', async () => {
  const orig = { find: Payment.find, rec: audit.record };
  const entries = [];
  Payment.find = () => ({ select() { return this; }, sort() { return this; }, limit() { return this; }, lean: async () => [] });
  audit.record = async (req, e) => { entries.push(e); };
  const headers = {};
  let body;
  try {
    await new Promise((resolve, reject) => {
      const res = { set: (h) => Object.assign(headers, h), send: (b) => { body = b; resolve(); } };
      revCtl.exportRevenueCsv({ query: { days: '7' }, userId: 'a1' }, res, reject);
    });
  } finally { Payment.find = orig.find; audit.record = orig.rec; }
  assert.match(headers['Content-Type'], /^text\/csv/);
  assert.match(headers['Content-Disposition'], /^attachment; filename="rotavo-revenue-\d{4}-\d{2}-\d{2}-7d\.csv"$/);
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(entries[0].action, 'admin.revenue.export');
  assert.equal(entries[0].metadata.days, 7);
  assert.ok(body.includes('Date,Payments,Amount (KES)'));
});

// ---- recently viewed ---------------------------------------------------------
const A = 'a'.repeat(24); const B = 'b'.repeat(24); const C = 'c'.repeat(24);

test('parseRecentIds: keeps valid ids in order, drops junk and duplicates, caps at 8', () => {
  assert.deepEqual(recent.parseRecentIds({ ids: `${A},nope,${B},${A}` }), [A, B]);
  assert.deepEqual(recent.parseRecentIds({ ids: [A, B] }), [A, B]);
  assert.deepEqual(recent.parseRecentIds({}), []);
  assert.deepEqual(recent.parseRecentIds({ ids: { $gt: '' } }), []);
  const many = Array.from({ length: 12 }, (_, i) => i.toString(16).padStart(24, '0')).join(',');
  assert.equal(recent.parseRecentIds({ ids: many }).length, 8);
});

test('recent: returns live ones in the order asked, lists gone ids, hides private fields', async () => {
  const orig = Vehicle.find;
  Vehicle.find = (f) => {
    assert.equal(f.status, 'published');
    return { populate() { return this; }, lean: async () => [
      { _id: B, make: 'Mazda', vin: 'JM1BK32F781123456', flags: { riskScore: 80 }, images: [{ url: 'u', sha256: 'x', phash: 'y', storageKey: 'k' }] },
      { _id: A, make: 'Toyota' },
    ] };
  };
  let out;
  try {
    await recent.listRecent({ query: { ids: `${A},${B},${C}` } }, { set() {}, json: (b) => { out = b; } }, (e) => { throw e; });
    await new Promise((r) => setImmediate(r));
  } finally { Vehicle.find = orig; }
  assert.deepEqual(out.data.map((v) => v._id), [A, B]);
  assert.deepEqual(out.gone, [C]);
  const json = JSON.stringify(out);
  for (const secret of ['JM1BK32F781123456', 'riskScore', 'sha256', 'phash', 'storageKey']) assert.ok(!json.includes(secret), secret);
});

test('recent: no ids means no database call', async () => {
  const orig = Vehicle.find;
  Vehicle.find = () => { throw new Error('should not query'); };
  let out;
  try {
    await recent.listRecent({ query: {} }, { set() {}, json: (b) => { out = b; } }, (e) => { throw e; });
    await new Promise((r) => setImmediate(r));
  } finally { Vehicle.find = orig; }
  assert.deepEqual(out, { data: [], gone: [] });
});

// ---- access ----------------------------------------------------------------
test('revenue.csv needs a sign-in; /vehicles/recent is public', async () => {
  const server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  try {
    assert.equal((await fetch(`${base}/admin/revenue.csv`)).status, 401);
    assert.notEqual((await fetch(`${base}/vehicles/recent`)).status, 401);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

// =============================================================
// END OF FILE: backend/tests/round24.test.js
// PROJECT: Rotavo Motors
// =============================================================
