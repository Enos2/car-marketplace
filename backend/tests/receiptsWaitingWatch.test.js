// =============================================================
// FILE: backend/tests/receiptsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview tells administrators when viewing payment
//   receipts have waited for review for more than 24 hours (a note, and a
//   warning from 10 receipts). Numbers only: no buyer, seller, receipt
//   number or amount. Without the Viewing model nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildWarnings, THRESHOLDS } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('one waiting receipt is a note, ten is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.receiptsWaitingWarn, 10);
  assert.deepEqual(buildWarnings({ ...base, receiptsWaiting: 0 }), []);
  const one = buildWarnings({ ...base, receiptsWaiting: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['receipts_waiting', 'info']]);
  assert.match(one[0].message, /^1 viewing payment receipt has been waiting for review for more than 24 hours/);
  const ten = buildWarnings({ ...base, receiptsWaiting: 10 });
  assert.equal(ten[0].level, 'warn');
  assert.match(ten[0].message, /^10 viewing payment receipts have been waiting/);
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

test('the overview counts pending receipts that have waited over 24 hours', () => withStubs(async () => {
  const asked = [];
  const Viewing = { countDocuments: async (f) => { asked.push(f); return 3; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Viewing });
  assert.equal(out.receiptsWaiting, 3);
  assert.ok(out.warnings.some((w) => w.code === 'receipts_waiting'));
  assert.equal(asked[0]['receipt.reviewStatus'], 'pending');
  assert.equal(asked[0]['receipt.pendingSince'].$lte.getTime(), new Date('2026-12-24T10:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|receiptNumber|amount|"buyer"|"seller"/i);
}));

test('without the Viewing model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.receiptsWaiting, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'receipts_waiting'));
}));

test('the route handler passes the Viewing model', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/adminSecurityController.js'), 'utf8');
  assert.match(c, /gather\(new Date\(\), \{ Report, Vehicle, Viewing(, Payment)?(, SellerProfile)? \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/receiptsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================