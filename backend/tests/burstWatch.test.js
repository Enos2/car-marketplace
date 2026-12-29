// =============================================================
// FILE: backend/tests/burstWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview warns about bursts: 30+ new accounts (counted from
//   the sign-up entries of the audit log) or 20+ new listings in the last hour
//   (automatic sign-ups or spam). Numbers only. The queries look back exactly one hour, and deleted listings are not counted.
//   Without the Vehicle model the listing number is 0.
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

test('thresholds: 30 accounts and 20 listings in an hour', () => {
  assert.equal(THRESHOLDS.signupsPerHour, 30);
  assert.equal(THRESHOLDS.listingsPerHour, 20);
});

test('signups: quiet below the threshold, a warning at it', () => {
  assert.deepEqual(buildWarnings({ ...base, signups1h: 29 }), []);
  assert.deepEqual(buildWarnings({ ...base }), []);
  const w = buildWarnings({ ...base, signups1h: 30 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['signups_burst', 'warn']]);
  assert.match(w[0].message, /^30 new accounts were created in the last hour\./);
});

test('listings: quiet below the threshold, a warning at it', () => {
  assert.deepEqual(buildWarnings({ ...base, listings1h: 19 }), []);
  const w = buildWarnings({ ...base, listings1h: 20 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['listings_burst', 'warn']]);
  assert.match(w[0].message, /^20 new listings were created in the last hour\./);
});

test('messages never carry addresses or names', () => {
  const all = buildWarnings({ ...base, signups1h: 500, listings1h: 500 });
  assert.equal(all.length, 2);
  assert.doesNotMatch(JSON.stringify(all), /@/);
});

function withStubs(signups, fn) {
  const orig = {
    ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find,
    rd: RefreshToken.distinct, mc: Message.countDocuments,
  };
  const auditQueries = [];
  AuditLog.countDocuments = async (q) => { auditQueries.push(q); return q && q.action === 'auth.register' ? signups : 0; };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  return fn(auditQueries).finally(() => {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  });
}

test('the overview counts accounts and listings created in the last hour', () => withStubs(41, async (auditQueries) => {
  const now = new Date('2026-12-29T07:00:00Z');
  const vehicleQueries = [];
  const Vehicle = { countDocuments: async (q) => { vehicleQueries.push(q); return q.createdAt ? 25 : 0; } };
  const out = await _internal.gather(now, { Vehicle });
  assert.equal(out.signups1h, 41);
  assert.equal(out.listings1h, 25);
  const since = new Date('2026-12-29T06:00:00Z').getTime();
  assert.equal(auditQueries.find((q) => q.action === 'auth.register').createdAt.$gte.getTime(), since);
  const lq = vehicleQueries.find((q) => q.createdAt);
  assert.equal(lq.createdAt.$gte.getTime(), since);
  assert.equal(lq.deletedAt, null);
  const codes = out.warnings.map((w) => w.code);
  assert.ok(codes.includes('signups_burst') && codes.includes('listings_burst'));
  assert.doesNotMatch(JSON.stringify(out), /@/);
}));

test('without the Vehicle model the listing number is 0', () => withStubs(0, async () => {
  const out = await _internal.gather(new Date('2026-12-29T07:00:00Z'));
  assert.equal(out.listings1h, 0);
  assert.equal(out.signups1h, 0);
  assert.deepEqual(out.warnings.filter((w) => /burst/.test(w.code)), []);
}));

// =============================================================
// END OF FILE: backend/tests/burstWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================