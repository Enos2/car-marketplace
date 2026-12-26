// =============================================================
// FILE: backend/tests/reportsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview tells administrators when user reports have been
//   open for more than 48 hours (a note, and a warning from 5 reports). A number
//   only: never who reported what. Without the Report model nothing changes.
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

test('one waiting report is a note, five is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.reportsWaitingWarn, 5);
  assert.deepEqual(buildWarnings({ ...base, reportsWaiting: 0 }), []);
  const one = buildWarnings({ ...base, reportsWaiting: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['reports_waiting', 'info']]);
  assert.match(one[0].message, /^1 report has been open for more than 48 hours/);
  const five = buildWarnings({ ...base, reportsWaiting: 5 });
  assert.equal(five[0].level, 'warn');
  assert.match(five[0].message, /^5 reports have been open/);
  assert.deepEqual(buildWarnings(base), []);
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

test('the overview counts open reports older than 48 hours', () => withStubs(async () => {
  const asked = [];
  const Report = { countDocuments: async (f) => { asked.push(f); return 3; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Report });
  assert.equal(out.reportsWaiting, 3);
  assert.ok(out.warnings.some((w) => w.code === 'reports_waiting'));
  assert.equal(asked[0].status, 'open');
  assert.equal(asked[0].createdAt.$lte.getTime(), new Date('2026-12-23T10:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"reason"|"reporter"|"reportedBy"/i);
}));

test('without the Report model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.reportsWaiting, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'reports_waiting'));
}));

test('the route handler passes the Report model', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/adminSecurityController.js'), 'utf8');
  assert.match(c, /gather\(new Date\(\), \{ Report(, Vehicle)?(, Viewing)?(, Payment)?(, SellerProfile)? \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/reportsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================