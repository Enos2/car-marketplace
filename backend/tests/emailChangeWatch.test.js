// =============================================================
// FILE: backend/tests/emailChangeWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview watches email-address changes: many refused
//   attempts (a stolen session trying to take over an account) is a warning, a
//   surge of completed changes is a note. Counts only, no addresses.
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
const codes = (d) => buildWarnings({ ...base, ...d }).map((w) => w.code);

test('thresholds are 5 refused and 10 completed changes a day', () => {
  assert.equal(THRESHOLDS.emailChangeFailuresPerDay, 5);
  assert.equal(THRESHOLDS.emailChangesPerDay, 10);
});

test('five refused changes is a warning, four is not', () => {
  assert.deepEqual(codes({ emailChangeFailed24h: 4 }), []);
  const w = buildWarnings({ ...base, emailChangeFailed24h: 5 });
  assert.deepEqual(w.map((x) => x.code), ['email_change_failures']);
  assert.equal(w[0].level, 'warn');
  assert.match(w[0].message, /^5 email-address changes were refused/);
});

test('ten completed changes is a note, nine is not', () => {
  assert.deepEqual(codes({ emailChanged24h: 9 }), []);
  const w = buildWarnings({ ...base, emailChanged24h: 10 });
  assert.deepEqual(w.map((x) => x.code), ['email_changes']);
  assert.equal(w[0].level, 'info');
});

test('missing numbers (old callers) change nothing', () => {
  assert.deepEqual(buildWarnings(base), []);
});

test('the overview counts both audit actions for the last 24 hours and shows no addresses', async () => {
  const asked = [];
  const origCount = AuditLog.countDocuments;
  const origAgg = AuditLog.aggregate;
  const origUserCount = User.countDocuments;
  const origUserFind = User.find;
  const origDistinct = RefreshToken.distinct;
  const origMessageCount = Message.countDocuments;
  AuditLog.countDocuments = async (f) => { asked.push(f); return f.action === 'auth.email.change.failed' ? 6 : f.action === 'auth.email.changed' ? 2 : 0; };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(new Date('2026-12-24T07:00:00Z'));
    assert.equal(out.emailChangeFailed24h, 6);
    assert.equal(out.emailChanged24h, 2);
    assert.ok(out.warnings.some((w) => w.code === 'email_change_failures'));
    const since = asked.find((f) => f.action === 'auth.email.changed').createdAt.$gte.getTime();
    assert.equal(since, new Date('2026-12-23T07:00:00Z').getTime());
    assert.doesNotMatch(JSON.stringify(out), /@/);
  } finally {
    AuditLog.countDocuments = origCount;
    AuditLog.aggregate = origAgg;
    User.countDocuments = origUserCount;
    User.find = origUserFind;
    RefreshToken.distinct = origDistinct;
    Message.countDocuments = origMessageCount;
  }
});

test('the admin page shows both numbers', () => {
  const p = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend/src/pages/AdminSecurity.jsx'), 'utf8');
  assert.match(p, /data\.emailChangeFailed24h/);
  assert.match(p, /data\.emailChanged24h/);
});

// =============================================================
// END OF FILE: backend/tests/emailChangeWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================