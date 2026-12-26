// =============================================================
// FILE: backend/tests/auctionsAndPaymentsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview also tells administrators when auctions have
//   waited more than 24 hours for approval (a note, a warning from 5) and when
//   payments have been held for manual review for more than 24 hours (a note,
//   a warning from 3). Numbers only: no seller, buyer, car, reference or amount.
//   Without the Auction or Payment model nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWarnings, THRESHOLDS } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('auctions waiting: one is a note, five is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.auctionsWaitingWarn, 5);
  assert.deepEqual(buildWarnings({ ...base, auctionsWaiting: 0 }), []);
  const one = buildWarnings({ ...base, auctionsWaiting: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['auctions_waiting', 'info']]);
  assert.match(one[0].message, /^1 auction has been waiting for approval for more than 24 hours/);
  const five = buildWarnings({ ...base, auctionsWaiting: 5 });
  assert.equal(five[0].level, 'warn');
  assert.match(five[0].message, /^5 auctions have been waiting/);
});

test('payments in review: one is a note, three is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.paymentsReviewWarn, 3);
  assert.deepEqual(buildWarnings({ ...base, paymentsReview: 0 }), []);
  const one = buildWarnings({ ...base, paymentsReview: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['payments_review', 'info']]);
  assert.match(one[0].message, /^1 payment has been held for manual review for more than 24 hours/);
  const three = buildWarnings({ ...base, paymentsReview: 3 });
  assert.equal(three[0].level, 'warn');
  assert.match(three[0].message, /^3 payments have been held/);
});

function withStubs(fn) {
  const orig = {
    ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find,
    rd: RefreshToken.distinct, mc: Message.countDocuments,
  };
  AuditLog.countDocuments = async () => 0;
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  return fn().finally(() => {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  });
}

test('the overview counts pending auctions and review payments last touched over 24 hours ago', () => withStubs(async () => {
  const aAsked = [];
  const pAsked = [];
  const Auction = { countDocuments: async (f) => { aAsked.push(f); return f.status === 'pending' ? 4 : 0; } };
  const Payment = { countDocuments: async (f) => { pAsked.push(f); return f.status === 'review' ? 2 : 0; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Auction, Payment });
  assert.equal(out.auctionsWaiting, 4);
  assert.equal(out.paymentsReview, 2);
  assert.ok(out.warnings.some((w) => w.code === 'auctions_waiting'));
  assert.ok(out.warnings.some((w) => w.code === 'payments_review'));
  const a = aAsked.find((f) => f.status === 'pending');
  const p = pAsked.find((f) => f.status === 'review');
  assert.equal(a.updatedAt.$lte.getTime(), new Date('2026-12-24T10:00:00Z').getTime());
  assert.equal(p.updatedAt.$lte.getTime(), new Date('2026-12-24T10:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"seller"|"buyer"|"title"|amount|reference/i);
}));

test('without the models the numbers are zero and no warnings appear', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.auctionsWaiting, 0);
  assert.equal(out.paymentsReview, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'auctions_waiting' || w.code === 'payments_review'));
}));

// =============================================================
// END OF FILE: backend/tests/auctionsAndPaymentsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================