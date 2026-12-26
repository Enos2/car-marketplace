// =============================================================
// FILE: backend/tests/verificationsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview tells administrators when seller verification
//   requests have waited more than 48 hours for a decision (a note, and a
//   warning from 5 requests). Numbers only: no name, ID number or document.
//   Without the SellerProfile model nothing changes.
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

test('one waiting request is a note, five is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.verificationsWaitingWarn, 5);
  assert.deepEqual(buildWarnings({ ...base, verificationsWaiting: 0 }), []);
  const one = buildWarnings({ ...base, verificationsWaiting: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['verifications_waiting', 'info']]);
  assert.match(one[0].message, /^1 seller verification request has been waiting for more than 48 hours/);
  const five = buildWarnings({ ...base, verificationsWaiting: 5 });
  assert.equal(five[0].level, 'warn');
  assert.match(five[0].message, /^5 seller verification requests have been waiting/);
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

test('the overview counts submitted requests older than 48 hours whose account is still pending', () => withStubs(async () => {
  const profileQueries = [];
  const userQueries = [];
  const SellerProfile = {
    find: (f) => {
      profileQueries.push(f);
      return { select() { return this; }, limit() { return this; }, lean: async () => [{ user: 'u1' }, { user: 'u2' }, {}] };
    },
  };
  const realCount = User.countDocuments;
  User.countDocuments = async (f) => { userQueries.push(f); return 2; };
  try {
    const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { SellerProfile });
    assert.equal(out.verificationsWaiting, 2);
    assert.ok(out.warnings.some((w) => w.code === 'verifications_waiting'));
    assert.equal(profileQueries[0]['verification.submittedAt'].$lte.getTime(), new Date('2026-12-23T10:00:00Z').getTime());
    const q = userQueries.find((f) => f.verificationStatus);
    assert.equal(q.verificationStatus, 'pending');
    assert.deepEqual(q._id.$in, ['u1', 'u2']);
    assert.doesNotMatch(JSON.stringify(out), /@|nationalId|legalName|documents/i);
  } finally {
    User.countDocuments = realCount;
  }
}));

test('with no submitted requests the user count is not even asked', () => withStubs(async () => {
  const SellerProfile = { find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { SellerProfile });
  assert.equal(out.verificationsWaiting, 0);
}));

test('without the SellerProfile model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.verificationsWaiting, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'verifications_waiting'));
}));

test('the route handler passes the SellerProfile model', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/adminSecurityController.js'), 'utf8');
  assert.match(c, /gather\(new Date\(\), \{ Report, Vehicle, Viewing, Payment, SellerProfile \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/verificationsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================