// =============================================================
// FILE: backend/tests/adminAccountSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The administrator tools "sign this account out everywhere" and "unlock
//   this account": a reason is required, your own account and closed accounts
//   are refused, sessions really are ended, the lockout really is cleared,
//   every use is audited with the reason, and the answer holds no account data.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const sessions = require('../src/services/sessionService');
const c = require('../src/controllers/adminAccountSecurityController');
const adminRouter = require('../src/routes/adminRoutes');

const ADMIN = '64b000000000000000000001';
const TARGET = '64b000000000000000000002';

function call(handler, { id = TARGET, body = { reason: 'Stolen session suspected' }, userId = ADMIN } = {}) {
  return new Promise((resolve) => {
    const req = { params: { id }, body, userId, ip: '203.0.113.9', get: () => 'test-agent', headers: {} };
    const res = { statusCode: 200, status(s) { this.statusCode = s; return this; }, json(b) { resolve({ status: this.statusCode, body: b, error: null }); return this; } };
    handler(req, res, (err) => resolve({ status: err && err.status, body: null, error: err }));
  });
}

function fakes(user) {
  const calls = { updates: [], revoked: [], audit: [] };
  const saved = { fb: User.findById, uo: User.updateOne, rv: sessions.revokeAllForUser, ac: AuditLog.create };
  User.findById = () => ({ select() { return this; }, lean: async () => user });
  User.updateOne = async (f, u) => { calls.updates.push([f, u]); return {}; };
  sessions.revokeAllForUser = async (id, why) => { calls.revoked.push([id, why]); };
  AuditLog.create = async (e) => { calls.audit.push(e); return {}; };
  const restore = () => { User.findById = saved.fb; User.updateOne = saved.uo; sessions.revokeAllForUser = saved.rv; AuditLog.create = saved.ac; };
  return { calls, restore };
}

for (const [name, handler] of [['sign-out', c.signOutEverywhere], ['unlock', c.unlockAccount]]) {
  test(`${name}: refuses a bad id, your own account, a missing or short reason, a missing user and a closed account`, async () => {
    const f = fakes({ status: 'active' });
    try {
      assert.equal((await call(handler, { id: 'nope' })).status, 400);
      assert.equal((await call(handler, { id: ADMIN })).status, 400);
      assert.equal((await call(handler, { body: {} })).status, 400);
      assert.equal((await call(handler, { body: { reason: 'abc' } })).status, 400);
      assert.equal((await call(handler, { body: { reason: 'x'.repeat(301) } })).status, 400);
      assert.equal(f.calls.updates.length, 0);
      assert.equal(f.calls.audit.length, 0);
    } finally { f.restore(); }
    const none = fakes(null);
    try { assert.equal((await call(handler)).status, 404); } finally { none.restore(); }
    const closed = fakes({ status: 'deleted' });
    try {
      assert.equal((await call(handler)).status, 409);
      assert.equal(closed.calls.updates.length, 0);
    } finally { closed.restore(); }
  });
}

test('sign-out ends every session, bumps the token version and audits the reason', async () => {
  const f = fakes({ status: 'active' });
  try {
    const r = await call(c.signOutEverywhere, { body: { reason: '  Stolen session suspected  ' } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { data: { signedOut: true } });
    assert.deepEqual(f.calls.updates, [[{ _id: TARGET }, { $inc: { tokenVersion: 1 } }]]);
    assert.deepEqual(f.calls.revoked, [[TARGET, 'admin']]);
    assert.equal(f.calls.audit.length, 1);
    const e = f.calls.audit[0];
    assert.equal(e.action, 'user.signout');
    assert.equal(String(e.actor), ADMIN);
    assert.equal(String(e.targetId), TARGET);
    assert.deepEqual(e.metadata, { reason: 'Stolen session suspected' });
  } finally { f.restore(); }
});

test('unlock clears the lockout and says whether the account was locked', async () => {
  const locked = fakes({ status: 'active', lockedUntil: new Date(Date.now() + 600000), failedLoginAttempts: 5 });
  try {
    const r = await call(c.unlockAccount);
    assert.deepEqual(r.body, { data: { unlocked: true, wasLocked: true } });
    assert.deepEqual(locked.calls.updates, [[{ _id: TARGET }, { $set: { failedLoginAttempts: 0, lockedUntil: null, lastFailedAt: null } }]]);
    assert.equal(locked.calls.revoked.length, 0);
    assert.equal(locked.calls.audit[0].action, 'user.unlock');
    assert.deepEqual(locked.calls.audit[0].metadata, { reason: 'Stolen session suspected', wasLocked: true });
  } finally { locked.restore(); }
  const clean = fakes({ status: 'active', lockedUntil: null, failedLoginAttempts: 0 });
  try {
    const r = await call(c.unlockAccount);
    assert.deepEqual(r.body, { data: { unlocked: true, wasLocked: false } });
  } finally { clean.restore(); }
});

test('the answers hold no account data', async () => {
  const f = fakes({ status: 'active', email: 'secret@example.com', name: 'Someone', lockedUntil: null });
  try {
    const a = await call(c.signOutEverywhere);
    const b = await call(c.unlockAccount);
    assert.doesNotMatch(JSON.stringify([a.body, b.body]), /secret|example\.com|Someone/);
  } finally { f.restore(); }
});

test('both routes exist under the administrator guard', () => {
  const found = [];
  for (const layer of adminRouter.stack) {
    if (layer.route && layer.route.methods.post && /\/users\/:id\/(sign-out|unlock)$/.test(layer.route.path)) found.push(layer.route.path);
  }
  assert.deepEqual(found.sort(), ['/users/:id/sign-out', '/users/:id/unlock']);
  const guard = adminRouter.stack[0];
  assert.ok(!guard.route, 'the first layer is the guard for every route below it');
});

// =============================================================
// END OF FILE: backend/tests/adminAccountSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================