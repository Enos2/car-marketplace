// =============================================================
// FILE: backend/tests/emailHealth.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The email health memory and the admin warning built on it. It keeps only
//   outcomes and times (never addresses or text), says "failing" when at least
//   5 of the last 20 attempts failed and at least half failed, or the last 5 all
//   failed, and clears itself as sends succeed again.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createTracker, WINDOW } = require('../src/services/emailHealth');
const { buildWarnings } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const feed = (t, results) => results.forEach((r) => t.record(r));

test('a fresh tracker is quiet', () => {
  const t = createTracker();
  assert.deepEqual(t.snapshot(), { sent: 0, failed: 0, lastFailureAt: null, lastSuccessAt: null, failing: false });
});

test('one or a few failures are not "failing"', () => {
  const t = createTracker();
  feed(t, [true, false, true, true, false, true, true, false]);
  assert.equal(t.isFailing(), false);
});

test('five failures in a row are "failing", even with no earlier history', () => {
  const t = createTracker();
  feed(t, [false, false, false, false]);
  assert.equal(t.isFailing(), false);
  feed(t, [false]);
  assert.equal(t.isFailing(), true);
});

test('at least 5 failures and at least half of the recent attempts', () => {
  const t = createTracker();
  feed(t, [false, true, false, true, false, true, false, true, false]);
  assert.equal(t.isFailing(), true); // 5 of 9
  const u = createTracker();
  feed(u, [false, true, true, true, false, true, true, true, false, true, true, true, false, true, true, true, false]);
  assert.equal(u.isFailing(), false); // 5 of 17 but under half
});

test('it recovers when sends succeed again', () => {
  const t = createTracker();
  feed(t, [false, false, false, false, false]);
  assert.equal(t.isFailing(), true);
  feed(t, Array(WINDOW).fill(true));
  assert.equal(t.isFailing(), false);
  assert.equal(t.snapshot().failed, 5);
  assert.equal(t.snapshot().sent, WINDOW);
});

test('it keeps times and counts only', () => {
  const t = createTracker();
  t.record(false, new Date('2026-12-29T07:00:00Z'));
  t.record(true, new Date('2026-12-29T07:05:00Z'));
  const s = t.snapshot();
  assert.equal(s.lastFailureAt.toISOString(), '2026-12-29T07:00:00.000Z');
  assert.equal(s.lastSuccessAt.toISOString(), '2026-12-29T07:05:00.000Z');
  assert.deepEqual(Object.keys(s).sort(), ['failed', 'failing', 'lastFailureAt', 'lastSuccessAt', 'sent']);
});

test('the module itself acts as the shared tracker the server uses', () => {
  const health = require('../src/services/emailHealth');
  health.reset();
  health.record(false);
  assert.equal(health.snapshot().failed, 1);
  assert.equal(health.isFailing(), false);
  health.reset();
  assert.equal(health.snapshot().failed, 0);
});

test('rule: a warning without any detail about people', () => {
  const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };
  assert.deepEqual(buildWarnings({ ...base, emailFailing: false }), []);
  assert.deepEqual(buildWarnings({ ...base }), []);
  const w = buildWarnings({ ...base, emailFailing: true });
  assert.deepEqual(w.map((x) => [x.code, x.level]), [['email_failing', 'warn']]);
  assert.match(w[0].message, /npm run test:email/);
  assert.doesNotMatch(w[0].message, /@/);
});

test('the email service records the outcome of every real delivery attempt', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'services', 'emailService.js'), 'utf8');
  assert.match(src, /emailHealth\.record\(true\)/);
  assert.match(src, /emailHealth\.record\(false\)/);
  assert.doesNotMatch(src, /emailHealth\.record\([^)]*(to|subject|text)/);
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

test('the overview shows counts and the warning, and nothing about people', () => withStubs(async () => {
  const t = createTracker();
  feed(t, [false, false, false, false, false, true]);
  const out = await _internal.gather(new Date('2026-12-29T07:00:00Z'), { emailHealth: t });
  assert.equal(out.emailFailing, true);
  assert.equal(out.emailSent, 1);
  assert.equal(out.emailFailed, 5);
  assert.ok(out.warnings.some((w) => w.code === 'email_failing'));
  assert.doesNotMatch(JSON.stringify(out), /@/);
}));

test('without the tracker nothing changes', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-29T07:00:00Z'));
  assert.equal(out.emailFailing, false);
  assert.equal(out.emailSent, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'email_failing'));
}));

// =============================================================
// END OF FILE: backend/tests/emailHealth.test.js
// PROJECT: Rotavo Motors
// =============================================================