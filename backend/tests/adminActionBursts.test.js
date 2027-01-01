// =============================================================
// FILE: backend/tests/adminActionBursts.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Many account suspensions or listing removals in one day can mean an
//   administrator account is misused (or a mistake is being repeated).
//   Numbers only; no account or listing is named in the warning.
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

test('suspensions warn at 10 in a day, not below', () => {
  assert.equal(THRESHOLDS.suspensionsPerDay, 10);
  assert.deepEqual(buildWarnings({ ...base, suspensions24h: 9 }), []);
  assert.deepEqual(buildWarnings({ ...base }), []);
  const w = buildWarnings({ ...base, suspensions24h: 10 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['suspensions_burst', 'warn']]);
  assert.match(w[0].message, /^10 accounts were suspended in the last 24 hours/);
});

test('removals warn at 20 in a day, not below', () => {
  assert.equal(THRESHOLDS.removalsPerDay, 20);
  assert.deepEqual(buildWarnings({ ...base, removals24h: 19 }), []);
  const w = buildWarnings({ ...base, removals24h: 20 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['removals_burst', 'warn']]);
  assert.match(w[0].message, /^20 listings were removed by administrators in the last 24 hours/);
  assert.doesNotMatch(w[0].message, /@/);
});

test('the overview counts both actions over the last 24 hours', async () => {
  const now = new Date('2027-01-01T07:00:00Z');
  const seen = [];
  const orig = { ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find, rd: RefreshToken.distinct, mc: Message.countDocuments };
  AuditLog.countDocuments = async (q) => {
    seen.push(q);
    if (q.action === 'user.suspend') return 12;
    if (q.action === 'vehicle.remove') return 25;
    return 0;
  };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(now);
    assert.equal(out.suspensions24h, 12);
    assert.equal(out.removals24h, 25);
    const codes = out.warnings.map((w) => w.code);
    assert.ok(codes.includes('suspensions_burst'));
    assert.ok(codes.includes('removals_burst'));
    for (const a of ['user.suspend', 'vehicle.remove']) {
      const q = seen.find((x) => x.action === a);
      assert.equal(q.createdAt.$gte.getTime(), now.getTime() - 24 * 3600000);
    }
  } finally {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  }
});

// =============================================================
// END OF FILE: backend/tests/adminActionBursts.test.js
// PROJECT: Rotavo Motors
// =============================================================