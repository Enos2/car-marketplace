// =============================================================
// FILE: backend/tests/passwordWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Two more account-takeover signs on the admin security page:
//   refused password changes (a stolen session guessing the current
//   password) and finished password resets (email used for takeover).
//   Numbers only; no names, addresses or reasons.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { buildWarnings, THRESHOLDS } = require('../src/services/securityOverview');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('refused password changes warn at 5 in a day, not below', () => {
  assert.equal(THRESHOLDS.passwordChangeFailuresPerDay, 5);
  assert.deepEqual(buildWarnings({ ...base, passwordChangeFailed24h: 4 }), []);
  assert.deepEqual(buildWarnings({ ...base }), []);
  const w = buildWarnings({ ...base, passwordChangeFailed24h: 5 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['password_change_failures', 'warn']]);
  assert.match(w[0].message, /^5 password changes were refused in the last 24 hours/);
});

test('finished password resets warn at 15 in a day, not below', () => {
  assert.equal(THRESHOLDS.resetsCompletedPerDay, 15);
  assert.deepEqual(buildWarnings({ ...base, resetsCompleted24h: 14 }), []);
  const w = buildWarnings({ ...base, resetsCompleted24h: 15 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['resets_completed', 'warn']]);
  assert.match(w[0].message, /^15 password resets were finished in the last 24 hours/);
  assert.doesNotMatch(w[0].message, /@/);
});

test('the overview counts both actions over the last 24 hours', async () => {
  const now = new Date('2026-12-31T07:00:00Z');
  const seen = [];
  const orig = { ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find, rd: RefreshToken.distinct, mc: Message.countDocuments };
  AuditLog.countDocuments = async (q) => {
    seen.push(q);
    if (q.action === 'auth.password.change.failed') return 7;
    if (q.action === 'auth.password.reset') return 20;
    return 0;
  };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(now);
    assert.equal(out.passwordChangeFailed24h, 7);
    assert.equal(out.resetsCompleted24h, 20);
    const codes = out.warnings.map((w) => w.code);
    assert.ok(codes.includes('password_change_failures'));
    assert.ok(codes.includes('resets_completed'));
    for (const a of ['auth.password.change.failed', 'auth.password.reset']) {
      const q = seen.find((x) => x.action === a);
      assert.equal(q.createdAt.$gte.getTime(), now.getTime() - 24 * 3600000);
    }
  } finally {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  }
});

// =============================================================
// END OF FILE: backend/tests/passwordWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================