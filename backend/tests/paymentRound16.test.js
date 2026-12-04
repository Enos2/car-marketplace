// =============================================================
// FILE: backend/tests/paymentRound16.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for paid promotions: phone and amount rules, the secret in the
//   callback URL, reading and judging M-Pesa callbacks, starting a payment
//   (checks happen before money is asked for), settling exactly once,
//   late and mismatching payments, lost callbacks (status check and
//   sweep), the M-Pesa adapter against a stubbed network, the mock
//   provider, and the real app's webhook/401 behaviour.
//   No database and no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const rules = require('../src/services/paymentRules');
const svc = require('../src/services/paymentService');
const mpesa = require('../src/services/paymentProviders/mpesaProvider');
const mock = require('../src/services/paymentProviders/mockProvider');
const adminPay = require('../src/controllers/adminPaymentController');
const env = require('../src/config/env');
const app = require('../src/app');

const SECRET = 'unit-test-secret';
const T0 = new Date('2026-12-04T10:00:00Z');
const min = 60000;

// ---------- fakes ----------------------------------------------------
function fakeVehicles(rows) {
  const store = new Map(rows.map((r) => [String(r._id), { ...r }]));
  return {
    store,
    findById: (id) => ({ select: async () => (store.get(String(id)) ? { ...store.get(String(id)) } : null) }),
    countDocuments: async (f) => [...store.values()].filter((v) =>
      String(v.seller) === String(f.seller) && v.status === 'published' && v.promotedUntil && v.promotedUntil > f.promotedUntil.$gt).length,
    findOneAndUpdate: async (f, u) => {
      const v = store.get(String(f._id));
      if (!v || v.status !== f.status) return null;
      if (v.promotedUntil && v.promotedUntil > T_NOW.value) return null;
      Object.assign(v, u.$set);
      return { ...v };
    },
    updateOne: async (f, u) => {
      const v = store.get(String(f._id));
      if (v && (f.promotedAt === undefined || +v.promotedAt === +f.promotedAt)) Object.assign(v, u.$set);
      return { modifiedCount: 1 };
    },
  };
}
const T_NOW = { value: T0 };

function fakePayments() {
  const rows = [];
  let n = 0;
  const matches = (r, f) => Object.entries(f).every(([k, v]) => {
    if (k === '$or') return v.some((alt) => matches(r, alt));
    if (v && typeof v === 'object' && v.$in) return v.$in.includes(r[k]);
    if (v && typeof v === 'object' && v.$lte) return +r[k] <= +v.$lte;
    return String(r[k]) === String(v);
  });
  return {
    rows,
    create: async (d) => {
      if (d.status === 'pending' && rows.some((r) => String(r.vehicle) === String(d.vehicle) && r.status === 'pending')) {
        const e = new Error('dup'); e.code = 11000; throw e;
      }
      n += 1;
      const row = { _id: `p${n}`, createdAt: T_NOW.value, ...d };
      rows.push(row);
      return row;
    },
    findById: async (id) => rows.find((r) => r._id === String(id)) || null,
    find: () => ({ limit: async () => rows.filter((r) => r.status === 'pending' && +r.createdAt <= +T_NOW.value - min) }),
    updateOne: async (f, u) => {
      const r = rows.find((x) => matches(x, f));
      if (r) Object.assign(r, u.$set);
      return { modifiedCount: r ? 1 : 0 };
    },
    updateMany: async (f, u) => {
      let c = 0;
      rows.filter((x) => matches(x, f)).forEach((r) => { Object.assign(r, u.$set); c += 1; });
      return { modifiedCount: c };
    },
    findOneAndUpdate: async (f, u) => {
      const r = rows.find((x) => matches(x, f));
      if (!r) return null;
      Object.assign(r, u.$set);
      return r;
    },
  };
}

function fakeProvider(answer = { state: 'pending' }) {
  const p = {
    name: 'mpesa', started: [], queries: 0, answer,
    startPayment: async (a) => { p.started.push(a); return { providerRef: `ws_CO_${p.started.length}`, customerMessage: 'Check your phone' }; },
    queryStatus: async () => { p.queries += 1; if (p.answer instanceof Error) throw p.answer; return p.answer; },
  };
  return p;
}

const cfg = { priceKes: 300, days: 7, maxActive: 2, pendingMinutes: 10, secret: SECRET, callbackBase: 'https://api.example.test' };

function world({ vehicles, provider = fakeProvider() } = {}) {
  T_NOW.value = T0;
  const Vehicle = fakeVehicles(vehicles || [{ _id: 'v1', seller: 'u1', status: 'published', promotedUntil: null, promotedAt: null, year: 2018, make: 'Toyota', model: 'Prado' }]);
  const Payment = fakePayments();
  const sent = [];
  const logs = [];
  return {
    Vehicle, Payment, provider, sent, logs,
    notify: (u, p) => { sent.push({ u, ...p }); return Promise.resolve(); },
    audit: { record: async (req, e) => { logs.push(e.action); } },
    cfg,
  };
}

const startArgs = (w, over = {}) => ({ ...w, userId: 'u1', vehicleId: 'v1', phone: '0712 345 678', now: T0, ...over });
const cb = (ref, code = 0, amount = 300, receipt = 'RCP123') => ({
  Body: { stkCallback: {
    MerchantRequestID: 'm1', CheckoutRequestID: ref, ResultCode: code, ResultDesc: code === 0 ? 'ok' : 'Request cancelled by user',
    ...(code === 0 ? { CallbackMetadata: { Item: [{ Name: 'Amount', Value: amount }, { Name: 'MpesaReceiptNumber', Value: receipt }, { Name: 'PhoneNumber', Value: 254712345678 }] } } : {}),
  } },
});
async function paidWorld(over) {
  const w = world(over);
  w.provider.answer = { state: 'success' };
  const out = await svc.startPromotionPayment(startArgs(w));
  return { w, id: out.payment._id, ref: w.Payment.rows[0].providerRef };
}
const callback = (w, id, body, token) => svc.handleCallback({ ...w, paymentId: id, token: token || rules.callbackToken(id, SECRET), body, now: T0 });

// ---------- phone and amount rules ----------------------------------
test('phone numbers are normalised and masked', () => {
  for (const v of ['0712345678', '+254712345678', '254712345678', '712 345 678', '0712-345-678', '0112345678']) {
    assert.match(rules.normalizePhone(v), /^254[17]\d{8}$/, v);
  }
  assert.equal(rules.normalizePhone('0712345678'), '254712345678');
  for (const v of ['', null, '12345', '0812345678', '+255712345678', 'abc', '07123456789']) assert.equal(rules.normalizePhone(v), null, String(v));
  assert.equal(rules.maskPhone('254712345678'), '2547****5678');
  assert.equal(rules.maskPhone('12'), '');
});

test('amounts: minor units and whole shillings only', () => {
  assert.equal(rules.toMinor(300), 30000);
  assert.equal(rules.toShillings(30000), 300);
  assert.equal(rules.toShillings(30050), null);
  assert.equal(rules.toShillings(0), null);
  assert.equal(rules.toMinor(-5), 0);
});

// ---------- callback token -------------------------------------------
test('callback token only verifies for the right payment and secret', () => {
  const t = rules.callbackToken('p1', SECRET);
  assert.match(t, /^[a-f0-9]{64}$/);
  assert.equal(rules.verifyCallbackToken('p1', t, SECRET), true);
  assert.equal(rules.verifyCallbackToken('p2', t, SECRET), false);
  assert.equal(rules.verifyCallbackToken('p1', t, 'other'), false);
  assert.equal(rules.verifyCallbackToken('p1', t.slice(0, 63), SECRET), false);
  assert.equal(rules.verifyCallbackToken('p1', 'x'.repeat(64), SECRET), false);
  assert.equal(rules.verifyCallbackToken('p1', undefined, SECRET), false);
});

// ---------- reading callbacks ----------------------------------------
test('parseDarajaCallback reads success, failure and rejects junk', () => {
  const ok = rules.parseDarajaCallback(cb('ws1'));
  assert.deepEqual(ok, { checkoutRequestId: 'ws1', resultCode: 0, success: true, desc: 'ok', receipt: 'RCP123', amountKes: 300 });
  const bad = rules.parseDarajaCallback(cb('ws1', 1032));
  assert.equal(bad.success, false);
  assert.equal(bad.amountKes, null);
  for (const junk of [null, {}, { Body: {} }, { Body: { stkCallback: { ResultCode: 0 } } }, { Body: { stkCallback: { CheckoutRequestID: 'x', ResultCode: 'abc' } } }, 'text']) {
    assert.equal(rules.parseDarajaCallback(junk), null);
  }
});

test('decideCallback judges every case', () => {
  const pay = (status, over = {}) => ({ status, providerRef: 'ws1', amountMinor: 30000, ...over });
  const parse = (code, amount) => rules.parseDarajaCallback(cb('ws1', code, amount));
  assert.equal(rules.decideCallback(pay('pending'), parse(0, 300)).action, 'activate');
  assert.equal(rules.decideCallback(pay('expired'), parse(0, 300)).action, 'activate'); // customer paid late
  assert.equal(rules.decideCallback(pay('pending'), parse(0, 1)).action, 'review');
  assert.equal(rules.decideCallback(pay('pending'), parse(0, 300.5)).action, 'review');
  assert.equal(rules.decideCallback(pay('pending'), parse(1032)).action, 'fail');
  assert.equal(rules.decideCallback(pay('expired'), parse(1032)).action, 'ignore');
  assert.equal(rules.decideCallback(pay('paid'), parse(0, 300)).action, 'ignore');
  assert.equal(rules.decideCallback(pay('pending', { providerRef: 'other' }), parse(0, 300)).action, 'ignore');
  assert.equal(rules.decideCallback(pay('pending', { providerRef: null }), parse(0, 300)).action, 'ignore');
  assert.equal(rules.decideCallback(pay('pending'), null).action, 'ignore');
});

test('needsAttention and isStale', () => {
  assert.equal(rules.needsAttention({ status: 'review' }), true);
  assert.equal(rules.needsAttention({ status: 'paid', activation: 'not_applied' }), true);
  assert.equal(rules.needsAttention({ status: 'paid', activation: 'not_applied', refundedAt: new Date() }), false);
  assert.equal(rules.needsAttention({ status: 'paid', activation: 'activated' }), false);
  assert.equal(rules.isStale({ status: 'pending', createdAt: new Date(+T0 - 11 * min) }, T0, 10), true);
  assert.equal(rules.isStale({ status: 'pending', createdAt: new Date(+T0 - 5 * min) }, T0, 10), false);
  assert.equal(rules.isStale({ status: 'paid', createdAt: new Date(+T0 - 50 * min) }, T0, 10), false);
});

// ---------- starting a payment ---------------------------------------
test('start: asks the phone, stores only a masked number, signs the callback URL', async () => {
  const w = world();
  const out = await svc.startPromotionPayment(startArgs(w));
  assert.equal(out.payment.status, 'pending');
  assert.equal(out.payment.amountKes, 300);
  assert.equal(out.payment.phoneMasked, '2547****5678');
  assert.equal(JSON.stringify(w.Payment.rows[0]).includes('254712345678'), false);
  assert.equal('providerRef' in out.payment, false);
  const sent = w.provider.started[0];
  assert.equal(sent.phone, '254712345678');
  assert.equal(sent.amountKes, 300);
  const m = /\/api\/payments\/webhook\/mpesa\/(p\d+)\/([a-f0-9]{64})$/.exec(sent.callbackUrl);
  assert.ok(m);
  assert.equal(rules.verifyCallbackToken(m[1], m[2], SECRET), true);
});

test('start: every check happens before money is requested', async () => {
  const cases = [
    [{ phone: 'nope' }, 400],
    [{ userId: 'someone-else' }, 403],
    [{ vehicleId: 'missing' }, 404],
  ];
  for (const [over, status] of cases) {
    const w = world();
    await assert.rejects(svc.startPromotionPayment(startArgs(w, over)), (e) => e.status === status);
    assert.equal(w.provider.started.length, 0);
  }
  const sold = world({ vehicles: [{ _id: 'v1', seller: 'u1', status: 'sold' }] });
  await assert.rejects(svc.startPromotionPayment(startArgs(sold)), (e) => e.status === 409 && e.code === 'NOT_PUBLISHED');
  const live = world({ vehicles: [{ _id: 'v1', seller: 'u1', status: 'published', promotedUntil: new Date(+T0 + day()) }] });
  await assert.rejects(svc.startPromotionPayment(startArgs(live)), (e) => e.code === 'ALREADY_PROMOTED');
  const full = world({ vehicles: [
    { _id: 'v1', seller: 'u1', status: 'published', promotedUntil: null },
    { _id: 'v2', seller: 'u1', status: 'published', promotedUntil: new Date(+T0 + day()) },
    { _id: 'v3', seller: 'u1', status: 'published', promotedUntil: new Date(+T0 + day()) },
  ] });
  await assert.rejects(svc.startPromotionPayment(startArgs(full)), (e) => e.code === 'PROMOTION_LIMIT');
  assert.equal(full.Payment.rows.length, 0);
});
function day() { return 86400000; }

test('start: unavailable when free or no provider', async () => {
  const w = world();
  await assert.rejects(svc.startPromotionPayment(startArgs(w, { cfg: { ...cfg, priceKes: 0 } })), (e) => e.status === 503);
  await assert.rejects(svc.startPromotionPayment(startArgs(w, { provider: null })), (e) => e.status === 503);
});

test('start: one waiting payment per listing; an old one does not block', async () => {
  const w = world();
  await svc.startPromotionPayment(startArgs(w));
  await assert.rejects(svc.startPromotionPayment(startArgs(w)), (e) => e.status === 409 && e.code === 'PAYMENT_IN_PROGRESS');
  const later = new Date(+T0 + 11 * min);
  T_NOW.value = later;
  const again = await svc.startPromotionPayment(startArgs(w, { now: later }));
  assert.equal(again.payment.status, 'pending');
  assert.equal(w.Payment.rows[0].status, 'expired');
});

test('start: a provider failure closes the payment and tells the caller', async () => {
  const w = world();
  w.provider.startPayment = async () => { throw new Error('boom'); };
  await assert.rejects(svc.startPromotionPayment(startArgs(w)), /boom/);
  assert.equal(w.Payment.rows[0].status, 'failed');
  // the listing is free to try again
  w.provider.startPayment = async () => ({ providerRef: 'ws2', customerMessage: 'ok' });
  const ok = await svc.startPromotionPayment(startArgs(w));
  assert.equal(ok.payment.status, 'pending');
});

// ---------- callbacks -------------------------------------------------
test('callback: a forged URL token is refused', async () => {
  const { w, id, ref } = await paidWorld();
  await assert.rejects(callback(w, id, cb(ref), 'f'.repeat(64)), (e) => e.status === 403);
  await assert.rejects(callback(w, id, cb(ref), rules.callbackToken(id, 'wrong')), (e) => e.status === 403);
  assert.equal(w.Vehicle.store.get('v1').promotedUntil, null);
});

test('callback: paid and confirmed starts the promotion once, even if sent twice', async () => {
  const { w, id, ref } = await paidWorld();
  const [a, b] = await Promise.all([callback(w, id, cb(ref)), callback(w, id, cb(ref))]);
  assert.deepEqual([a.result, b.result].sort(), ['activated', 'already']);
  const v = w.Vehicle.store.get('v1');
  assert.equal(+v.promotedUntil, +new Date(+T0 + 7 * day()));
  const p = w.Payment.rows[0];
  assert.equal(p.status, 'paid');
  assert.equal(p.receipt, 'RCP123');
  assert.equal(p.activation, 'activated');
  assert.equal(p.settledBy, 'callback');
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].u, 'u1');
  assert.deepEqual(w.logs, ['payment.paid']);
});

test('callback: a "paid" claim the provider does not confirm starts nothing', async () => {
  const { w, id, ref } = await paidWorld();
  w.provider.answer = { state: 'pending' };
  assert.equal((await callback(w, id, cb(ref))).result, 'unconfirmed');
  w.provider.answer = new Error('network down');
  assert.equal((await callback(w, id, cb(ref))).result, 'unconfirmed');
  w.provider.answer = { state: 'failed', desc: 'x' };
  assert.equal((await callback(w, id, cb(ref))).result, 'unconfirmed');
  assert.equal(w.Vehicle.store.get('v1').promotedUntil, null);
  assert.equal(w.Payment.rows[0].status, 'pending');
});

test('callback: a wrong amount is flagged for review, not activated', async () => {
  const { w, id, ref } = await paidWorld();
  const r = await callback(w, id, cb(ref, 0, 1));
  assert.equal(r.result, 'review');
  assert.equal(w.Payment.rows[0].status, 'review');
  assert.equal(w.Vehicle.store.get('v1').promotedUntil, null);
  assert.equal(rules.needsAttention(w.Payment.rows[0]), true);
  assert.deepEqual(w.logs, ['payment.review']);
});

test('callback: wrong reference, junk and failures', async () => {
  const { w, id, ref } = await paidWorld();
  assert.equal((await callback(w, id, cb('someone-elses-ref'))).result, 'ignored');
  assert.equal((await callback(w, id, { nonsense: true })).result, 'ignored');
  assert.equal((await callback(w, 'p999', cb(ref))).result, 'ignored');
  assert.equal((await callback(w, id, cb(ref, 1032))).result, 'failed');
  assert.equal(w.Payment.rows[0].status, 'failed');
  assert.equal(w.Payment.rows[0].failureReason, 'Request cancelled by user');
  // a success that arrives after a failure is not honoured twice: status failed is final
  assert.equal(w.Vehicle.store.get('v1').promotedUntil, null);
});

test('callback: money for an expired payment is still honoured', async () => {
  const { w, id, ref } = await paidWorld();
  w.Payment.rows[0].status = 'expired';
  assert.equal((await callback(w, id, cb(ref))).result, 'activated');
  assert.equal(w.Payment.rows[0].status, 'paid');
});

test('callback: money taken but the car was sold -> not applied, seller told, admin sees it', async () => {
  const { w, id, ref } = await paidWorld();
  w.Vehicle.store.get('v1').status = 'sold';
  assert.equal((await callback(w, id, cb(ref))).result, 'not_applied');
  const p = w.Payment.rows[0];
  assert.equal(p.status, 'paid');
  assert.equal(p.activation, 'not_applied');
  assert.equal(rules.needsAttention(p), true);
  assert.match(w.sent[0].body, /refunded/);
  assert.match(w.sent[0].body, /RCP123/);
  assert.deepEqual(w.logs, ['payment.not_applied']);
});

test('callback: the seller limit reached meanwhile -> not applied and rolled back', async () => {
  const { w, id, ref } = await paidWorld({ vehicles: [
    { _id: 'v1', seller: 'u1', status: 'published', promotedUntil: null, year: 2018, make: 'Toyota', model: 'Prado' },
    { _id: 'v2', seller: 'u1', status: 'published', promotedUntil: null },
    { _id: 'v3', seller: 'u1', status: 'published', promotedUntil: null },
  ] });
  // two other listings get promoted between the payment starting and its confirmation
  for (const k of ['v2', 'v3']) w.Vehicle.store.get(k).promotedUntil = new Date(+T0 + day());
  assert.equal((await callback(w, id, cb(ref))).result, 'not_applied');
  assert.equal(w.Vehicle.store.get('v1').promotedUntil, null);
});

// ---------- lost callbacks --------------------------------------------
test('refresh: settles from the provider when no callback arrived; throttled', async () => {
  const { w } = await paidWorld();
  const first = await svc.refreshPayment({ ...w, payment: w.Payment.rows[0], now: T0, minGapMs: 5000 });
  assert.equal(first.status, 'paid');
  assert.equal(first.settledBy, 'query');
  assert.equal(w.Vehicle.store.get('v1').promotedUntil !== null, true);

  const w2 = world();
  await svc.startPromotionPayment(startArgs(w2));
  const p = w2.Payment.rows[0];
  await svc.refreshPayment({ ...w2, payment: p, now: T0 });
  await svc.refreshPayment({ ...w2, payment: p, now: new Date(+T0 + 2000), minGapMs: 5000 });
  assert.equal(w2.provider.queries, 1);
});

test('refresh: failed answer fails the payment; no answer expires it only after the wait', async () => {
  const w = world();
  await svc.startPromotionPayment(startArgs(w));
  w.provider.answer = { state: 'failed', desc: 'Wrong PIN' };
  const f = await svc.refreshPayment({ ...w, payment: w.Payment.rows[0], now: T0, minGapMs: 0 });
  assert.equal(f.status, 'failed');
  assert.equal(f.failureReason, 'Wrong PIN');

  const x = world();
  await svc.startPromotionPayment(startArgs(x));
  const early = await svc.refreshPayment({ ...x, payment: x.Payment.rows[0], now: new Date(+T0 + 5 * min), minGapMs: 0 });
  assert.equal(early.status, 'pending');
  const late = await svc.refreshPayment({ ...x, payment: x.Payment.rows[0], now: new Date(+T0 + 11 * min), minGapMs: 0 });
  assert.equal(late.status, 'expired');
});

test('refresh: a provider outage leaves the payment pending', async () => {
  const w = world();
  await svc.startPromotionPayment(startArgs(w));
  w.provider.answer = new Error('down');
  const r = await svc.refreshPayment({ ...w, payment: w.Payment.rows[0], now: T0, minGapMs: 0 });
  assert.equal(r.status, 'pending');
});

test('sweep: settles old pending payments and reports counts', async () => {
  const w = world({ vehicles: [
    { _id: 'v1', seller: 'u1', status: 'published', promotedUntil: null },
    { _id: 'v2', seller: 'u2', status: 'published', promotedUntil: null },
    { _id: 'v3', seller: 'u3', status: 'published', promotedUntil: null },
  ] });
  await svc.startPromotionPayment(startArgs(w, { vehicleId: 'v1', userId: 'u1' }));
  await svc.startPromotionPayment(startArgs(w, { vehicleId: 'v2', userId: 'u2' }));
  await svc.startPromotionPayment(startArgs(w, { vehicleId: 'v3', userId: 'u3' }));
  const answers = [{ state: 'success' }, { state: 'failed', desc: 'no' }, { state: 'pending' }];
  w.provider.queryStatus = async () => answers.shift();
  const now = new Date(+T0 + 12 * min);
  T_NOW.value = now;
  const out = await svc.sweepPayments({ ...w, now });
  assert.deepEqual(out, { examined: 3, paid: 1, failed: 1, expired: 1 });
});

// ---------- what the client sees --------------------------------------
test('toClient never exposes the provider reference', async () => {
  const w = world();
  await svc.startPromotionPayment(startArgs(w));
  const c = svc.toClient(w.Payment.rows[0]);
  assert.equal(JSON.stringify(c).includes('ws_CO'), false);
  assert.deepEqual(Object.keys(c).sort(), ['_id', 'activation', 'amountKes', 'createdAt', 'failureReason', 'paidAt', 'phoneMasked', 'receipt', 'status', 'vehicle']);
});

// ---------- admin shape -----------------------------------------------
test('admin payment rows show a masked phone and the attention flag', () => {
  const row = adminPay._internal.shape({
    _id: 'p1', status: 'paid', amountMinor: 30000, phoneMasked: '2547****5678', activation: 'not_applied', receipt: 'R1',
    user: { _id: 'u1', name: 'Ann' }, vehicle: { _id: 'v1', year: 2018, make: 'Toyota', model: 'Prado' },
  });
  assert.equal(row.needsAttention, true);
  assert.equal(row.amountKes, 300);
  assert.equal(row.vehicle.label, '2018 Toyota Prado');
  assert.equal(JSON.stringify(row).includes('email'), false);
});

// ---------- M-Pesa adapter against a stubbed network -------------------
function stubFetch(handler) {
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), opts });
    const { status = 200, json } = await handler(String(url), opts);
    return { ok: status >= 200 && status < 300, status, json: async () => json };
  };
  return { calls, restore: () => { global.fetch = original; } };
}
const mcfg = { env: 'sandbox', consumerKey: 'KEY', consumerSecret: 'SECRET', shortcode: '174379', passkey: 'PASSKEY' };

test('mpesa: helpers build the Daraja timestamp, password and answer states', () => {
  const i = mpesa._internal;
  assert.equal(i.timestamp(new Date('2026-12-04T10:00:05Z')), '20261204130005'); // Nairobi time
  assert.equal(i.password('174379', 'PASS', '20261204130005'), Buffer.from('174379PASS20261204130005').toString('base64'));
  assert.equal(i.mapQueryAnswer(true, { ResultCode: '0', ResultDesc: 'ok' }).state, 'success');
  assert.equal(i.mapQueryAnswer(true, { ResultCode: '1032', ResultDesc: 'cancelled' }).state, 'failed');
  assert.equal(i.mapQueryAnswer(false, { errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' }).state, 'pending');
  assert.equal(i.mapQueryAnswer(false, null).state, 'pending');
});

test('mpesa: STK push sends the right request and caches the access token', async () => {
  const net = stubFetch((url) => {
    if (url.includes('/oauth/')) return { json: { access_token: 'TOK', expires_in: '3599' } };
    return { json: { ResponseCode: '0', CheckoutRequestID: 'ws_CO_1', CustomerMessage: 'Success. Request accepted for processing' } };
  });
  try {
    const p = mpesa.create(mcfg);
    const a = { phone: '254712345678', amountKes: 300, reference: 'RMabcdef1234567', description: 'Promotion payment', callbackUrl: 'https://api.example.test/cb' };
    const r1 = await p.startPayment(a);
    await p.startPayment(a);
    assert.equal(r1.providerRef, 'ws_CO_1');
    assert.equal(net.calls.filter((c) => c.url.includes('/oauth/')).length, 1);
    const push = net.calls.find((c) => c.url.includes('stkpush'));
    assert.match(push.url, /^https:\/\/sandbox\.safaricom\.co\.ke\//);
    assert.equal(push.opts.headers.Authorization, 'Bearer TOK');
    const body = JSON.parse(push.opts.body);
    assert.equal(body.Amount, 300);
    assert.equal(body.PartyA, '254712345678');
    assert.equal(body.BusinessShortCode, '174379');
    assert.equal(body.CallBackURL, 'https://api.example.test/cb');
    assert.ok(body.AccountReference.length <= 12);
    assert.ok(body.TransactionDesc.length <= 13);
    assert.equal(JSON.stringify(body).includes('PASSKEY'), false); // only the derived password is sent
  } finally { net.restore(); }
});

test('mpesa: refusals and outages become clean errors without secrets', async () => {
  let net = stubFetch((url) => (url.includes('/oauth/') ? { json: { access_token: 'T', expires_in: '3599' } } : { status: 400, json: { errorCode: '400.002.02', errorMessage: 'Bad Request - Invalid PhoneNumber' } }));
  try {
    await assert.rejects(mpesa.create(mcfg).startPayment({ phone: '254712345678', amountKes: 300, reference: 'r', description: 'd', callbackUrl: 'u' }),
      (e) => e.status === 502 && e.code === 'PROVIDER_REFUSED' && !/KEY|SECRET|PASSKEY/.test(e.message));
  } finally { net.restore(); }
  net = stubFetch(() => { throw new Error('ECONNRESET'); });
  try {
    await assert.rejects(mpesa.create(mcfg).startPayment({ phone: '254712345678', amountKes: 300, reference: 'r', description: 'd', callbackUrl: 'u' }),
      (e) => e.status === 502 && e.code === 'PROVIDER_UNREACHABLE');
  } finally { net.restore(); }
  net = stubFetch(() => ({ status: 401, json: { errorMessage: 'Invalid credentials' } }));
  try {
    await assert.rejects(mpesa.create(mcfg).queryStatus('ws1'), (e) => e.code === 'PROVIDER_AUTH');
  } finally { net.restore(); }
});

test('mpesa: query maps Safaricom answers', async () => {
  const answers = [
    { json: { ResultCode: '0', ResultDesc: 'The service request is processed successfully.' } },
    { json: { ResultCode: '2001', ResultDesc: 'The initiator information is invalid.' } },
    { status: 500, json: { errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' } },
  ];
  const net = stubFetch((url) => (url.includes('/oauth/') ? { json: { access_token: 'T', expires_in: '3599' } } : answers.shift()));
  try {
    const p = mpesa.create({ ...mcfg, env: 'production' });
    assert.equal((await p.queryStatus('ws1')).state, 'success');
    assert.equal((await p.queryStatus('ws1')).state, 'failed');
    assert.equal((await p.queryStatus('ws1')).state, 'pending');
    assert.match(net.calls[0].url, /^https:\/\/api\.safaricom\.co\.ke\//);
  } finally { net.restore(); }
});

// ---------- mock provider ---------------------------------------------
test('mock provider: pending, then success; numbers ending 0000 fail', async () => {
  let t = 1000;
  const p = mock.create({ now: () => t });
  const a = await p.startPayment({ phone: '254712345678' });
  const b = await p.startPayment({ phone: '254712340000' });
  assert.equal((await p.queryStatus(a.providerRef)).state, 'pending');
  t += 5000;
  assert.equal((await p.queryStatus(a.providerRef)).state, 'success');
  assert.equal((await p.queryStatus(b.providerRef)).state, 'failed');
  assert.equal((await p.queryStatus('nope')).state, 'pending');
});

// ---------- the real app ----------------------------------------------
function request(server, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port: server.address().port, method, path,
      headers: { 'Content-Type': 'application/json', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) },
    }, (res) => {
      let buf = '';
      res.on('data', (c) => { buf += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: buf ? JSON.parse(buf) : null }));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('app: payment routes need a sign-in; the webhook needs no CSRF token but does need the secret', async () => {
  const server = http.createServer(app).listen(0);
  try {
    assert.equal((await request(server, 'GET', '/api/payments/config')).status, 401);
    assert.equal((await request(server, 'GET', '/api/payments/mine')).status, 401);
    // POST without a CSRF token is stopped by CSRF protection before anything else
    assert.equal((await request(server, 'POST', '/api/payments/promotions/507f1f77bcf86cd799439011', { phone: '0712345678' })).status, 403);
    assert.equal((await request(server, 'GET', '/api/admin/payments')).status, 401);
    assert.equal((await request(server, 'PATCH', '/api/admin/payments/507f1f77bcf86cd799439011/refunded', {})).status, 403); // CSRF stops it first

    const id = '507f1f77bcf86cd799439011';
    const forged = await request(server, 'POST', `/api/payments/webhook/mpesa/${id}/${'a'.repeat(64)}`, cb('x'));
    assert.equal(forged.status, 403); // wrong secret

    const token = rules.callbackToken(id, env.PAYMENT_WEBHOOK_SECRET);
    // Same URL shape with the right secret passes WITHOUT a CSRF token, which proves the webhook sits before CSRF.
    const junk = await request(server, 'POST', `/api/payments/webhook/mpesa/${id}/${token}`, { hello: 'world' });
    assert.equal(junk.status, 200);
    assert.deepEqual(junk.body, { ResultCode: 0, ResultDesc: 'Accepted' });
  } finally { server.close(); }
});

// =============================================================
// END OF FILE: backend/tests/paymentRound16.test.js
// PROJECT: Rotavo Motors
// =============================================================
