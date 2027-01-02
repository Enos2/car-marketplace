// =============================================================
// FILE: backend/tests/adminMisuseWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Two signs that an administrator account may be misused: many private
//   seller verification records opened, and many audit-log or revenue
//   downloads. Numbers only; the warnings never name an administrator
//   (the audit log does).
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

test('opened verification records warn at 20 in a day, not below', () => {
  assert.equal(THRESHOLDS.recordsViewedPerDay, 20);
  assert.deepEqual(buildWarnings({ ...base, recordsViewed24h: 19 }), []);
  assert.deepEqual(buildWarnings({ ...base }), []);
  const w = buildWarnings({ ...base, recordsViewed24h: 20 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['records_viewed', 'warn']]);
  assert.match(w[0].message, /^Administrators opened 20 private records \(seller verification records or account activity histories\)/);
});

test('audit and revenue downloads warn at 5 in a day, not below', () => {
  assert.equal(THRESHOLDS.adminExportsPerDay, 5);
  assert.deepEqual(buildWarnings({ ...base, adminExports24h: 4 }), []);
  const w = buildWarnings({ ...base, adminExports24h: 5 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['admin_exports', 'warn']]);
  assert.match(w[0].message, /^The audit log or the revenue report was downloaded 5 times/);
  assert.doesNotMatch(w[0].message, /@/);
});

test('the overview counts record and account-history views together, and adds both kinds of download together', async () => {
  const now = new Date('2027-01-01T07:00:00Z');
  const seen = [];
  const orig = { ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find, rd: RefreshToken.distinct, mc: Message.countDocuments };
  AuditLog.countDocuments = async (q) => {
    seen.push(q);
    if (q.action === 'verification.viewed') return 20;
    if (q.action === 'user.activity.viewed') return 5;
    if (q.action === 'audit.exported') return 3;
    if (q.action === 'admin.revenue.export') return 4;
    return 0;
  };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(now);
    assert.equal(out.recordsViewed24h, 25);
    assert.equal(out.adminExports24h, 7);
    const codes = out.warnings.map((w) => w.code);
    assert.ok(codes.includes('records_viewed'));
    assert.ok(codes.includes('admin_exports'));
    for (const a of ['verification.viewed', 'user.activity.viewed', 'audit.exported', 'admin.revenue.export']) {
      const q = seen.find((x) => x.action === a);
      assert.equal(q.createdAt.$gte.getTime(), now.getTime() - 24 * 3600000);
    }
  } finally {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  }
});

// =============================================================
// END OF FILE: backend/tests/adminMisuseWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================