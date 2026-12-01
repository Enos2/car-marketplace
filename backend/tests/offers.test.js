// =============================================================
// FILE: backend/tests/offers.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for price offers: the pure rules (amount limits, who may do
//   what, expiry, agreed price), the expiry sweep with a small fake
//   model, notification wiring, and that the routes need a sign-in.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/offerRules');
const { sweepOffers } = require('../src/services/offerSweep');
const Notification = require('../src/models/Notification');
const prefs = require('../src/services/notificationPrefsService');
const emailSvc = require('../src/services/notificationEmailService');
const app = require('../src/app');

const LIST = 500000000; // KES 5,000,000 in cents

test('a new offer must be a whole amount between 50% and 100% of asking', () => {
  assert.deepEqual(rules.cleanNewOffer({ amount: 450000000, message: ' Cash buyer ' }, LIST), { amount: 450000000, message: 'Cash buyer' });
  assert.equal(rules.cleanNewOffer({ amount: '250000000' }, LIST).amount, 250000000);
  assert.equal(rules.cleanNewOffer({ amount: LIST }, LIST).amount, LIST);
  for (const bad of [0, -5, 1.5, 'abc', null, undefined, NaN, Infinity, {}, []]) {
    assert.throws(() => rules.cleanNewOffer({ amount: bad }, LIST), { status: 400 }, String(bad));
  }
  assert.throws(() => rules.cleanNewOffer({ amount: 249999999 }, LIST), { code: 'OFFER_TOO_LOW' });
  assert.throws(() => rules.cleanNewOffer({ amount: LIST + 1 }, LIST), { code: 'OFFER_TOO_HIGH' });
  assert.throws(() => rules.cleanNewOffer({ amount: 300000000 }, 0), { status: 400 });
});

test('offer messages are cleaned and limited', () => {
  assert.equal(rules.cleanNewOffer({ amount: 300000000, message: 'hi\u0000 there' }, LIST).message, 'hi there');
  assert.equal(rules.cleanNewOffer({ amount: 300000000 }, LIST).message, '');
  assert.throws(() => rules.cleanNewOffer({ amount: 300000000, message: 'x'.repeat(501) }, LIST), { status: 400 });
  assert.throws(() => rules.cleanNewOffer({ amount: 300000000, message: 5 }, LIST), { status: 400 });
  assert.throws(() => rules.cleanNewOffer(null, LIST), { status: 400 });
});

test('a counter offer must be above the buyer offer and not above asking', () => {
  assert.equal(rules.cleanCounter({ amount: 470000000 }, 450000000, LIST).amount, 470000000);
  assert.throws(() => rules.cleanCounter({ amount: 450000000 }, 450000000, LIST), { code: 'COUNTER_TOO_LOW' });
  assert.throws(() => rules.cleanCounter({ amount: 400000000 }, 450000000, LIST), { code: 'COUNTER_TOO_LOW' });
  assert.throws(() => rules.cleanCounter({ amount: LIST + 1 }, 450000000, LIST), { code: 'OFFER_TOO_HIGH' });
});

test('transitions: who may do what', () => {
  assert.equal(rules.nextStatus('pending', 'seller', 'accept'), 'accepted');
  assert.equal(rules.nextStatus('pending', 'seller', 'decline'), 'declined');
  assert.equal(rules.nextStatus('pending', 'seller', 'counter'), 'countered');
  assert.equal(rules.nextStatus('pending', 'buyer', 'withdraw'), 'withdrawn');
  assert.equal(rules.nextStatus('countered', 'buyer', 'accept'), 'accepted');
  assert.equal(rules.nextStatus('countered', 'buyer', 'withdraw'), 'withdrawn');
  assert.equal(rules.nextStatus('countered', 'seller', 'decline'), 'declined');
});

test('transitions: forbidden moves are 409 INVALID_TRANSITION', () => {
  const bad = [
    ['pending', 'buyer', 'accept'], // a buyer cannot accept their own offer
    ['pending', 'seller', 'withdraw'],
    ['countered', 'seller', 'accept'], // seller cannot accept their own counter
    ['countered', 'seller', 'counter'],
    ['accepted', 'seller', 'decline'],
    ['accepted', 'buyer', 'withdraw'],
    ['declined', 'buyer', 'accept'],
    ['expired', 'seller', 'accept'],
    ['withdrawn', 'seller', 'accept'],
    ['pending', 'admin', 'accept'],
    ['pending', 'seller', 'delete'],
    ['pending', 'seller', '__proto__'],
    ['constructor', 'seller', 'accept'],
  ];
  for (const [status, actor, action] of bad) {
    assert.throws(() => rules.nextStatus(status, actor, action), { status: 409, code: 'INVALID_TRANSITION' }, `${status}/${actor}/${action}`);
  }
});

test('expiry, open state, agreed price and roles', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  assert.equal(rules.expiryFrom(now).toISOString(), '2026-12-04T12:00:00.000Z');
  assert.equal(rules.isExpired({ status: 'pending', expiresAt: new Date('2026-12-01T11:59:59Z') }, now), true);
  assert.equal(rules.isExpired({ status: 'pending', expiresAt: new Date('2026-12-01T12:00:01Z') }, now), false);
  assert.equal(rules.isExpired({ status: 'accepted', expiresAt: new Date('2020-01-01') }, now), false);
  assert.equal(rules.isOpen({ status: 'countered' }), true);
  assert.equal(rules.isOpen({ status: 'declined' }), false);
  assert.equal(rules.isOpen(null), false);
  assert.equal(rules.agreedAmount({ status: 'accepted', amount: 100, counterAmount: 120 }), 120);
  assert.equal(rules.agreedAmount({ status: 'accepted', amount: 100, counterAmount: null }), 100);
  assert.equal(rules.agreedAmount({ status: 'pending', amount: 100 }), null);
  const offer = { buyer: 'b1', seller: 's1' };
  assert.equal(rules.roleOf(offer, 'b1'), 'buyer');
  assert.equal(rules.roleOf(offer, 's1'), 'seller');
  assert.equal(rules.roleOf(offer, 'x'), null);
  assert.equal(rules.roleOf(offer, undefined), null);
});

test('money text is readable', () => {
  assert.equal(rules.formatMoney(450000000, 'KES'), 'KES 4,500,000');
  assert.equal(rules.formatMoney(12345, 'USD'), 'USD 123');
});

test('sweep closes only open, overdue offers once and notifies both sides', async () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const docs = [
    { _id: 1, buyer: 'b1', seller: 's1', open: true, expiresAt: new Date('2026-12-01T10:00:00Z'), status: 'pending' },
    { _id: 2, buyer: 'b2', seller: 's1', open: true, expiresAt: new Date('2026-12-02T10:00:00Z'), status: 'pending' },
    { _id: 3, buyer: 'b3', seller: 's1', open: false, expiresAt: new Date('2026-11-01T10:00:00Z'), status: 'declined' },
  ];
  const Offer = {
    find: (f) => ({
      select: () => ({ limit: () => ({ lean: async () => docs.filter((d) => d.open === f.open && d.expiresAt <= f.expiresAt.$lte) }) }),
    }),
    async updateOne(f, u) {
      const d = docs.find((x) => x._id === f._id);
      if (!d || d.open !== f.open || d.expiresAt > f.expiresAt.$lte) return { modifiedCount: 0 };
      Object.assign(d, u.$set);
      return { modifiedCount: 1 };
    },
  };
  const sent = [];
  const notify = (user, p) => sent.push([user, p.type, p.link]);
  assert.deepEqual(await sweepOffers({ Offer, notify, now }), { examined: 1, expired: 1 });
  assert.equal(docs[0].status, 'expired');
  assert.equal(docs[0].open, false);
  assert.equal(docs[1].status, 'pending');
  assert.deepEqual(sent, [['b1', 'offer.update', '/offers'], ['s1', 'offer.update', '/seller/offers']]);
  assert.deepEqual(await sweepOffers({ Offer, notify, now }), { examined: 0, expired: 0 });
  assert.equal(sent.length, 2);
});

test('offer notification types exist, can be muted, and email never repeats the text', () => {
  for (const t of ['offer.new', 'offer.update']) {
    assert.ok(Notification.TYPES.includes(t), t);
    assert.ok(prefs.MUTABLE_TYPES.includes(t), t);
    assert.ok(emailSvc.EMAILABLE_TYPES.includes(t), t);
    const mail = emailSvc.buildEmail({ type: t, title: 'New offer', body: 'KES 4,500,000 offered', link: '/seller/offers', base: 'https://rotavo-motors.web.app' });
    assert.ok(!mail.paragraphs.join(' ').includes('4,500,000'), t);
  }
});

test('the offer model allows one open offer per buyer per car', () => {
  const Offer = require('../src/models/Offer');
  const idx = Offer.schema.indexes().find(([k]) => k.vehicle === 1 && k.buyer === 1);
  assert.ok(idx, 'index exists');
  assert.equal(idx[1].unique, true);
  assert.deepEqual(idx[1].partialFilterExpression, { open: true });
});

// ---- Routes need a sign-in -------------------------------------
const GOOD_ORIGIN = 'https://rotavo-motors.web.app';
let server;
let base;
test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function csrfHeaders() {
  const res = await fetch(`${base}/api/auth/csrf`, { headers: { Origin: GOOD_ORIGIN } });
  const { csrfToken } = await res.json();
  const hit = res.headers.getSetCookie().find((c) => c.startsWith('rm_csrf='));
  return { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken, Cookie: `rm_csrf=${hit.split(';')[0].slice(8)}` };
}

test('offer routes answer 401 without a session', async () => {
  const id = '64b000000000000000000001';
  for (const [method, path] of [
    ['GET', '/api/offers/mine'],
    ['GET', '/api/offers/received'],
    ['GET', `/api/offers/for-vehicle/${id}`],
    ['POST', `/api/offers/${id}/respond`],
    ['POST', `/api/vehicles/${id}/offers`],
  ]) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: await csrfHeaders(),
      body: method === 'POST' ? '{}' : undefined,
    });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('offer POSTs without a CSRF token are refused', async () => {
  const res = await fetch(`${base}/api/vehicles/64b000000000000000000001/offers`, {
    method: 'POST',
    headers: { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'CSRF_INVALID');
});

// =============================================================
// END OF FILE: backend/tests/offers.test.js
// PROJECT: Rotavo Motors
// =============================================================
