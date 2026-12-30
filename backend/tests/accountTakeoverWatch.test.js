// =============================================================
// FILE: backend/tests/accountTakeoverWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Three more admin warnings built from the audit log, numbers only:
//     reset_flood   30+ password-reset requests in the last hour
//     mfa_disabled  5+ two-factor switch-offs in the last 24 hours
//     mfa_locked    3+ accounts locked out of two-factor codes in the last 24 hours
//   The queries use the right action names and windows.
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
const codes = (d) => buildWarnings({ ...base, ...d }).map((w) => w.code);

test('thresholds', () => {
  assert.equal(THRESHOLDS.resetRequestsPerHour, 30);
  assert.equal(THRESHOLDS.mfaDisabledPerDay, 5);
  assert.equal(THRESHOLDS.mfaLockedPerDay, 3);
});

test('each rule is quiet just below its threshold and warns at it', () => {
  assert.deepEqual(codes({ resetRequests1h: 29, mfaDisabled24h: 4, mfaLocked24h: 2 }), []);
  assert.deepEqual(codes({}), []);
  assert.deepEqual(codes({ resetRequests1h: 30 }), ['reset_flood']);
  assert.deepEqual(codes({ mfaDisabled24h: 5 }), ['mfa_disabled']);
  assert.deepEqual(codes({ mfaLocked24h: 3 }), ['mfa_locked']);
});

test('all three are warnings and carry no names or addresses', () => {
  const w = buildWarnings({ ...base, resetRequests1h: 99, mfaDisabled24h: 99, mfaLocked24h: 99 });
  assert.deepEqual(w.map((x) => x.level), ['warn', 'warn', 'warn']);
  assert.match(w[0].message, /^99 password-reset requests were made in the last hour\./);
  assert.match(w[1].message, /^Two-factor was switched off 99 times in the last 24 hours\./);
  assert.match(w[2].message, /^99 accounts were locked out of two-factor codes in the last 24 hours/);
  assert.doesNotMatch(JSON.stringify(w), /@/);
});

test('the overview asks the audit log for the right actions and windows', async () => {
  const now = new Date('2026-12-30T07:00:00Z');
  const seen = [];
  const orig = { ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find, rd: RefreshToken.distinct, mc: Message.countDocuments };
  AuditLog.countDocuments = async (q) => {
    seen.push(q);
    return { 'auth.password.reset.requested': 31, 'auth.mfa.disabled': 6, 'auth.mfa.locked': 3 }[q.action] || 0;
  };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(now);
    assert.equal(out.resetRequests1h, 31);
    assert.equal(out.mfaDisabled24h, 6);
    assert.equal(out.mfaLocked24h, 3);
    assert.deepEqual(out.warnings.map((w) => w.code).sort(), ['mfa_disabled', 'mfa_locked', 'reset_flood']);
    const since = (action) => seen.find((q) => q.action === action).createdAt.$gte.getTime();
    assert.equal(since('auth.password.reset.requested'), now.getTime() - 3600000);
    assert.equal(since('auth.mfa.disabled'), now.getTime() - 24 * 3600000);
    assert.equal(since('auth.mfa.locked'), now.getTime() - 24 * 3600000);
    assert.doesNotMatch(JSON.stringify(out), /@/);
  } finally {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  }
});

// =============================================================
// END OF FILE: backend/tests/accountTakeoverWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================