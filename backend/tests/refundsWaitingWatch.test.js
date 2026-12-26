// =============================================================
// FILE: backend/tests/refundsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview warns administrators when a seller paid for a
//   promotion that could not start and the money has still not been refunded
//   after 24 hours. Numbers only: no seller, car, payment reference or amount.
//   Without the Payment model nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildWarnings } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('one unrefunded payment is already a warning, none is silent', () => {
  assert.deepEqual(buildWarnings({ ...base, refundsWaiting: 0 }), []);
  const one = buildWarnings({ ...base, refundsWaiting: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['refunds_waiting', 'warn']]);
  assert.match(one[0].message, /^1 paid promotion could not start and has not been refunded after 24 hours\. Money is owed to a seller\.$/);
  const three = buildWarnings({ ...base, refundsWaiting: 3 });
  assert.match(three[0].message, /^3 paid promotions could not start and have not been refunded after 24 hours\. Money is owed to sellers\.$/);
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

test('the overview counts paid, not-started, unrefunded payments older than 24 hours', () => withStubs(async () => {
  const asked = [];
  const Payment = { countDocuments: async (f) => { asked.push(f); return 2; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Payment });
  assert.equal(out.refundsWaiting, 2);
  assert.ok(out.warnings.some((w) => w.code === 'refunds_waiting'));
  assert.equal(asked[0].status, 'paid');
  assert.equal(asked[0].activation, 'not_applied');
  assert.equal(asked[0].refundedAt, null);
  assert.equal(asked[0].paidAt.$lte.getTime(), new Date('2026-12-24T10:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|amount|reference|"user"|"vehicle"/i);
}));

test('without the Payment model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.refundsWaiting, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'refunds_waiting'));
}));

test('the route handler passes the Payment model', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/adminSecurityController.js'), 'utf8');
  assert.match(c, /gather\(new Date\(\), \{ Report, Vehicle, Viewing, Payment(, SellerProfile)? \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/refundsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================