// =============================================================
// FILE: backend/tests/financeRound17.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for Round 17: the finance calculator (loan maths, validation,
//   term comparison, the public route), payment receipt emails (wording,
//   never throwing, sent once and only when the promotion started), and
//   the seller's payment history rows.
//   No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const fin = require('../src/services/financingRules');
const receipt = require('../src/services/paymentReceipt');
const svc = require('../src/services/paymentService');
const rules = require('../src/services/paymentRules');
const app = require('../src/app');

// ---------- finance maths ---------------------------------------------
test('finance: known loan figures', () => {
  const r = fin.estimate({ price: 1000000, deposit: 0, months: 12, ratePct: 12 });
  assert.equal(r.loanAmount, 1000000);
  assert.ok(Math.abs(r.monthlyPayment - 88848.79) < 0.02);
  assert.ok(Math.abs(r.totalPayable - r.monthlyPayment * 12) < 0.2);
  assert.ok(Math.abs(r.totalInterest - (r.totalPayable - 1000000)) < 0.2);
});

test('finance: a 0% rate is price over months, deposit reduces the loan', () => {
  const r = fin.estimate({ price: 1200000, deposit: 300000, months: 36, ratePct: 0 });
  assert.equal(r.loanAmount, 900000);
  assert.equal(r.monthlyPayment, 25000);
  assert.equal(r.totalInterest, 0);
  assert.equal(r.totalCost, 1200000);
  assert.equal(r.depositPct, 25);
});

test('finance: defaults apply and income share is reported', () => {
  const r = fin.estimate({ price: 2000000, deposit: 400000, income: 200000 });
  assert.equal(r.months, fin.DEFAULT_MONTHS);
  assert.equal(r.ratePct, fin.DEFAULT_RATE_PCT);
  assert.ok(r.incomeSharePct > 0);
});

test('finance: bad input is a 400', () => {
  const bad = [
    { price: 0 }, { price: 'abc' }, {}, { price: 1000, deposit: 1000 }, { price: 1000, deposit: -1 },
    { price: 1000, months: 3 }, { price: 1000, months: 120 }, { price: 1000, months: 12.5 },
    { price: 1000, ratePct: 99 }, { price: 1000, ratePct: -1 }, { price: 1e12 },
  ];
  for (const b of bad) {
    assert.throws(() => fin.estimate(b), (e) => e.status === 400, JSON.stringify(b));
  }
});

test('finance: longer terms lower the instalment and raise the interest', () => {
  const rows = fin.compareTerms({ price: 3000000, deposit: 600000, ratePct: 14 });
  assert.deepEqual(rows.map((x) => x.months), fin.TERMS);
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].monthlyPayment < rows[i - 1].monthlyPayment);
    assert.ok(rows[i].totalInterest > rows[i - 1].totalInterest);
  }
});

// ---------- receipts ---------------------------------------------------
const pay = {
  _id: '507f1f77bcf86cd799439011', user: 'u1', vehicle: 'v1', amountMinor: 30000,
  receipt: 'RCP123', phoneMasked: '2547****678', paidAt: new Date('2026-12-04T10:00:00Z'),
};

test('receipt: wording has the reference, amount and M-Pesa receipt; no full phone', () => {
  const m = receipt.buildReceipt({ payment: pay, vehicleLabel: '2018 Toyota Prado', days: 7, appUrl: 'https://rotavo.test/', name: 'Amina' });
  const all = [m.subject, ...m.paragraphs].join('\n');
  assert.match(all, /RM-99439011/);
  assert.match(all, /KES 300/);
  assert.match(all, /RCP123/);
  assert.match(all, /2018 Toyota Prado/);
  assert.match(all, /2547\*\*\*\*678/);
  assert.equal(m.ctaUrl, 'https://rotavo.test/seller/listings');
});

test('receipt sender: sends to the seller, never throws', async () => {
  const sent = [];
  const User = { findById: () => ({ select: () => ({ lean: async () => ({ email: 'a@b.test', name: 'Amina' }) }) }) };
  const ok = receipt.makeReceiptSender({ User, buttonEmail: async (m) => { sent.push(m); return { ok: true }; }, appUrl: 'https://x.test' });
  assert.equal(await ok(pay, { year: 2018, make: 'Toyota', model: 'Prado' }, 7), true);
  assert.equal(sent[0].to, 'a@b.test');

  const noUser = receipt.makeReceiptSender({ User: { findById: () => ({ select: () => ({ lean: async () => null }) }) }, buttonEmail: async () => ({ ok: true }), appUrl: '' });
  assert.equal(await noUser(pay, null, 7), false);

  const boom = receipt.makeReceiptSender({ User: { findById: () => { throw new Error('db down'); } }, buttonEmail: async () => ({ ok: true }), appUrl: '' });
  assert.equal(await boom(pay, null, 7), false);

  const mailFail = receipt.makeReceiptSender({ User, buttonEmail: async () => { throw new Error('smtp'); }, appUrl: '' });
  assert.equal(await mailFail(pay, null, 7), false);
});

// minimal fakes for settle()
function settleWorld({ vehicleOk = true, sendReceipt }) {
  const row = { _id: 'p1', user: 'u1', vehicle: 'v1', status: 'pending', amountMinor: 30000 };
  const Payment = {
    findOneAndUpdate: async (f, u) => {
      if (!f.status.$in.includes(row.status)) return null;
      Object.assign(row, u.$set);
      return row;
    },
    updateOne: async (f, u) => { Object.assign(row, u.$set); },
  };
  const veh = { _id: 'v1', seller: 'u1', status: 'published', promotedUntil: null, year: 2018, make: 'Toyota', model: 'Prado' };
  const Vehicle = {
    findById: () => ({ select: async () => (vehicleOk ? { ...veh } : null) }),
    countDocuments: async () => 0,
    findOneAndUpdate: async (f, u) => { Object.assign(veh, u.$set); return { ...veh }; },
    updateOne: async () => ({}),
  };
  const logs = [];
  return {
    row,
    args: {
      Payment, Vehicle, notify: () => Promise.resolve(), audit: { record: async (r, e) => { logs.push(e.action); } },
      sendReceipt, payment: row, outcome: { success: true, receipt: 'RCP9' }, source: 'callback',
      cfg: { days: 7, maxActive: 2 }, now: new Date('2026-12-04T10:00:00Z'),
    },
  };
}

test('settle: the receipt is sent once when the promotion starts', async () => {
  const calls = [];
  const w = settleWorld({ sendReceipt: async (p, v, d) => { calls.push({ p, v, d }); } });
  assert.equal((await svc.settle(w.args)).result, 'activated');
  assert.equal((await svc.settle(w.args)).result, 'already');
  await new Promise((r) => setImmediate(r));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].d, 7);
  assert.equal(calls[0].p.receipt, 'RCP9');
});

test('settle: no receipt when the promotion could not start; a failing sender is harmless', async () => {
  const calls = [];
  const w = settleWorld({ vehicleOk: false, sendReceipt: async () => { calls.push(1); } });
  assert.equal((await svc.settle(w.args)).result, 'not_applied');
  assert.equal(calls.length, 0);

  const w2 = settleWorld({ sendReceipt: () => { throw new Error('boom'); } });
  assert.equal((await svc.settle(w2.args)).result, 'activated');
});

// ---------- seller history rows ----------------------------------------
test('toSeller: shows the car, a reference and the refunded flag; hides provider details', () => {
  const row = svc.toSeller({
    _id: '507f1f77bcf86cd799439011', status: 'paid', amountMinor: 30000, phoneMasked: '2547****678', receipt: 'R1',
    providerRef: 'ws_CO_secret', vehicle: { _id: 'v1', year: 2018, make: 'Toyota', model: 'Prado' }, refundedAt: new Date(),
  });
  assert.equal(row.vehicleLabel, '2018 Toyota Prado');
  assert.equal(row.vehicle, 'v1');
  assert.equal(row.refunded, true);
  assert.equal(row.reference, 'RM-99439011');
  assert.equal(row.amountKes, rules.toShillings(30000));
  assert.equal(JSON.stringify(row).includes('ws_CO_secret'), false);

  const gone = svc.toSeller({ _id: 'abc12345', status: 'failed', amountMinor: 30000, vehicle: null });
  assert.equal(gone.vehicleLabel, '');
  assert.equal(gone.refunded, false);
});

// ---------- the real app ----------------------------------------------
function get(server, path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path }, (res) => {
      let buf = '';
      res.on('data', (c) => { buf += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: buf ? JSON.parse(buf) : null }));
    }).on('error', reject);
  });
}

test('app: the finance estimate is public, validates input, and payment history needs a sign-in', async () => {
  const server = http.createServer(app).listen(0);
  try {
    const ok = await get(server, '/api/finance/estimate?price=2000000&deposit=400000&months=48&rate=14');
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.loanAmount, 1600000);
    assert.equal(ok.body.compare.length, 4);
    assert.ok(ok.body.disclaimer);
    assert.equal((await get(server, '/api/finance/estimate')).status, 400);
    assert.equal((await get(server, '/api/finance/estimate?price=1000&deposit=2000')).status, 400);
    assert.equal((await get(server, '/api/finance/estimate?price=1000&vehicleId=nope')).status < 500, true);
    assert.equal((await get(server, '/api/payments/mine')).status, 401);
  } finally {
    server.close();
  }
});

// =============================================================
// END OF FILE: backend/tests/financeRound17.test.js
// PROJECT: Rotavo Motors
// =============================================================
