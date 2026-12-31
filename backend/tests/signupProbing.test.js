// =============================================================
// FILE: backend/tests/signupProbing.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sign-up says "Email already registered" (a deliberate trade-off for a clearer
//   sign-up), so someone can probe which addresses have accounts. Each refused
//   sign-up is now recorded without the address, and 30+ in an hour raise the
//   signup_probing warning. The answer to the caller is unchanged.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const auth = require('../src/controllers/authController');
const { buildWarnings, THRESHOLDS } = require('../src/services/securityOverview');
const { _internal } = require('../src/controllers/adminSecurityController');

function callHandler(handler, body) {
  return new Promise((resolve) => {
    const req = { body, ip: '203.0.113.7', get: () => 'test-agent', headers: {}, id: 'r1' };
    const res = { statusCode: 200, status(s) { this.statusCode = s; return this; }, json(b) { resolve({ status: this.statusCode, body: b, error: null }); return this; }, cookie() { return this; } };
    handler(req, res, (err) => resolve({ status: err && err.status, body: null, error: err }));
  });
}

test('a refused sign-up is recorded without the address, and the answer is unchanged', async () => {
  const saved = { findOne: User.findOne, create: AuditLog.create };
  const entries = [];
  User.findOne = () => ({ lean: async () => ({ _id: 'u1' }) });
  AuditLog.create = async (e) => { entries.push(e); return {}; };
  try {
    const r = await callHandler(auth.register, { name: 'A', email: 'probe-victim@example.com', password: 'Long-Enough-Pass-123!' });
    assert.equal(r.status, 409);
    assert.equal(r.error.message, 'Email already registered');
    assert.equal(entries.length, 1);
    const e = entries[0];
    assert.equal(e.action, 'auth.register.refused');
    assert.equal(e.actor, null);
    assert.equal(e.targetId, null);
    assert.deepEqual(e.metadata, { reason: 'email-taken' });
    assert.equal(e.ip, '203.0.113.7');
    assert.doesNotMatch(JSON.stringify(e), /probe-victim|example\.com|Long-Enough/);
  } finally {
    User.findOne = saved.findOne; AuditLog.create = saved.create;
  }
});

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('the warning appears at 30 refused sign-ups in an hour, not below', () => {
  assert.equal(THRESHOLDS.signupsRefusedPerHour, 30);
  assert.deepEqual(buildWarnings({ ...base, signupsRefused1h: 29 }), []);
  assert.deepEqual(buildWarnings({ ...base }), []);
  const w = buildWarnings({ ...base, signupsRefused1h: 30 });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['signup_probing', 'warn']]);
  assert.match(w[0].message, /^30 sign-ups were refused in the last hour because the address already has an account\./);
  assert.doesNotMatch(w[0].message, /@/);
});

test('the overview counts the entries of the last hour', async () => {
  const now = new Date('2026-12-31T07:00:00Z');
  const seen = [];
  const orig = { ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find, rd: RefreshToken.distinct, mc: Message.countDocuments };
  AuditLog.countDocuments = async (q) => { seen.push(q); return q.action === 'auth.register.refused' ? 44 : 0; };
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(now);
    assert.equal(out.signupsRefused1h, 44);
    assert.ok(out.warnings.some((w) => w.code === 'signup_probing'));
    const q = seen.find((x) => x.action === 'auth.register.refused');
    assert.equal(q.createdAt.$gte.getTime(), now.getTime() - 3600000);
  } finally {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  }
});

// =============================================================
// END OF FILE: backend/tests/signupProbing.test.js
// PROJECT: Rotavo Motors
// =============================================================