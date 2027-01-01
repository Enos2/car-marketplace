// =============================================================
// FILE: backend/tests/adminAccountActivity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The administrator view of one account's security activity: it shows the
//   fixed list of events with shortened addresses, mixes in what an
//   administrator did (without naming the administrator or the reason), shows
//   yes/no facts only, refuses your own account, and records every look.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const { buildAccountView, ADMIN_ACTIONS } = require('../src/services/adminAccountActivity');
const { getUserActivity } = require('../src/controllers/adminAccountActivityController');
const adminRouter = require('../src/routes/adminRoutes');

const ADMIN = '64b000000000000000000001';
const TARGET = '64b000000000000000000002';
const NOW = new Date('2027-01-02T10:00:00Z');
const at = (m) => new Date(NOW.getTime() - m * 60000);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

test('the state holds yes/no facts only', () => {
  const v = buildAccountView({ role: 'seller', status: 'active', lockedUntil: new Date(NOW.getTime() + 60000), emailVerifiedAt: at(5), mfa: { enabled: true }, email: 'x@example.com', passwordHash: 'h' }, [], [], NOW);
  assert.deepEqual(v.state, { role: 'seller', status: 'active', locked: true, mfaEnabled: true, emailConfirmed: true });
  const none = buildAccountView({ role: 'buyer', status: 'active', lockedUntil: new Date(NOW.getTime() - 1000), mfa: {} }, [], [], NOW);
  assert.deepEqual(none.state, { role: 'buyer', status: 'active', locked: false, mfaEnabled: false, emailConfirmed: false });
  assert.deepEqual(buildAccountView(null, null, null, NOW).events, []);
});

test('own events and administrator actions are mixed, newest first, and the administrator is never named', () => {
  const own = [
    { action: 'auth.login.failed', createdAt: at(10), ip: '41.80.12.34', userAgent: UA },
    { action: 'auth.login.success', createdAt: at(60), ip: '41.80.12.34', userAgent: UA },
    { action: 'not.a.security.event', createdAt: at(5), ip: '1.2.3.4', userAgent: UA },
  ];
  const adminRows = [
    { action: 'user.signout', createdAt: at(20), actor: ADMIN, metadata: { reason: 'Stolen session suspected' } },
    { action: 'user.unlock', createdAt: at(2), actor: ADMIN },
    { action: 'vehicle.remove', createdAt: at(1) },
  ];
  const v = buildAccountView({ role: 'buyer', status: 'active' }, own, adminRows, NOW);
  assert.deepEqual(v.events.map((e) => e.label), [
    'Sign-in lockout cleared by an administrator',
    'Wrong password entered',
    'Signed out of every device by an administrator',
    'Signed in',
  ]);
  assert.deepEqual(v.events.map((e) => e.byAdmin), [true, false, true, false]);
  assert.equal(v.events[1].address, '41.80.x.x');
  assert.match(v.events[1].device, /Chrome/);
  assert.equal(v.events[1].attention, true);
  const text = JSON.stringify(v);
  assert.doesNotMatch(text, /Stolen session|64b0000|41\.80\.12|Mozilla|reason|actor/);
});

test('the list is cut at 50 events', () => {
  const own = Array.from({ length: 80 }, (_, i) => ({ action: 'auth.login.success', createdAt: at(i), ip: '1.2.3.4', userAgent: UA }));
  assert.equal(buildAccountView({}, own, [], NOW).events.length, 50);
});

function call(params, userId = ADMIN) {
  return new Promise((resolve) => {
    const req = { params, body: {}, userId, ip: '203.0.113.9', get: () => 'test-agent', headers: {} };
    const res = { statusCode: 200, status(s) { this.statusCode = s; return this; }, json(b) { resolve({ status: this.statusCode, body: b, error: null }); return this; } };
    getUserActivity(req, res, (err) => resolve({ status: err && err.status, body: null, error: err }));
  });
}

function fakes(user, own = [], adminRows = []) {
  const seen = { find: [], audit: [] };
  const saved = { fb: User.findById, af: AuditLog.find, ac: AuditLog.create };
  User.findById = () => ({ select() { return this; }, lean: async () => user });
  AuditLog.find = (q) => {
    seen.find.push(q);
    const rows = q.actor ? own : adminRows;
    return { sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => rows };
  };
  AuditLog.create = async (e) => { seen.audit.push(e); return {}; };
  return { seen, restore() { User.findById = saved.fb; AuditLog.find = saved.af; AuditLog.create = saved.ac; } };
}

test('the handler refuses a bad id, your own account and a missing user, and records nothing then', async () => {
  const f = fakes({ role: 'buyer', status: 'active' });
  try {
    assert.equal((await call({ id: 'nope' })).status, 400);
    assert.equal((await call({ id: ADMIN })).status, 400);
    assert.equal(f.seen.audit.length, 0);
  } finally { f.restore(); }
  const none = fakes(null);
  try { assert.equal((await call({ id: TARGET })).status, 404); assert.equal(none.seen.audit.length, 0); } finally { none.restore(); }
});

test('the handler reads both kinds of entries for that account only, and records the look', async () => {
  const f = fakes(
    { role: 'seller', status: 'active', mfa: { enabled: false } },
    [{ action: 'auth.login.failed', createdAt: at(3), ip: '41.80.12.34', userAgent: UA }],
    [{ action: 'user.signout', createdAt: at(1) }],
  );
  try {
    const r = await call({ id: TARGET });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.events.length, 2);
    assert.equal(r.body.data.state.role, 'seller');
    const own = f.seen.find.find((q) => q.actor);
    const adm = f.seen.find.find((q) => q.targetId);
    assert.equal(own.actor, TARGET);
    assert.equal(adm.targetId, TARGET);
    assert.deepEqual(adm.action.$in, ADMIN_ACTIONS);
    assert.equal(f.seen.audit.length, 1);
    const e = f.seen.audit[0];
    assert.equal(e.action, 'user.activity.viewed');
    assert.equal(String(e.actor), ADMIN);
    assert.equal(String(e.targetId), TARGET);
    assert.deepEqual(e.metadata, {});
    assert.doesNotMatch(JSON.stringify(r.body), /41\.80\.12|Mozilla/);
  } finally { f.restore(); }
});

test('the route exists under the administrator guard', () => {
  const hit = adminRouter.stack.some((l) => l.route && l.route.methods.get && l.route.path === '/users/:id/activity');
  assert.ok(hit);
  assert.ok(!adminRouter.stack[0].route);
});

// =============================================================
// END OF FILE: backend/tests/adminAccountActivity.test.js
// PROJECT: Rotavo Motors
// =============================================================