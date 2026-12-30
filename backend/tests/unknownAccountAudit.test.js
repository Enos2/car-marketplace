// =============================================================
// FILE: backend/tests/unknownAccountAudit.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guessing usually targets addresses that have no account. The sign-in and
//   password-reset routes therefore write an audit entry for an unknown address
//   too, so the admin security page (failed sign-ins by address, reset flood)
//   can see the attack. The entry has no actor, no target and no email: only the
//   action, a flag and the request's address and browser. The answers to the
//   caller stay exactly the same as for a known account.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const auth = require('../src/controllers/authController');

function callHandler(handler, body) {
  return new Promise((resolve) => {
    const req = { body, ip: '203.0.113.9', get: () => 'test-agent', headers: {}, id: 'r1' };
    const res = {
      statusCode: 200,
      status(s) { this.statusCode = s; return this; },
      json(b) { resolve({ status: this.statusCode, body: b, error: null }); return this; },
      cookie() { return this; },
    };
    handler(req, res, (err) => resolve({ status: err && err.status, body: null, error: err }));
  });
}

async function withUnknownAccount(fn) {
  const saved = { findOne: User.findOne, dv: User.dummyVerify, create: AuditLog.create };
  const entries = [];
  User.findOne = () => ({ select: async () => null, then: (ok) => Promise.resolve(null).then(ok) });
  User.dummyVerify = async () => {};
  AuditLog.create = async (e) => { entries.push(e); return {}; };
  try { return await fn(entries); } finally {
    User.findOne = saved.findOne; User.dummyVerify = saved.dv; AuditLog.create = saved.create;
  }
}

test('a sign-in for an unknown address is recorded, without the address', () => withUnknownAccount(async (entries) => {
  const r = await callHandler(auth.login, { email: 'nobody@example.com', password: 'Whatever123!' });
  assert.equal(r.status, 401);
  assert.equal(r.error.message, 'Invalid credentials');
  assert.equal(entries.length, 1);
  const e = entries[0];
  assert.equal(e.action, 'auth.login.failed');
  assert.equal(e.actor, null);
  assert.equal(e.targetId, null);
  assert.deepEqual(e.metadata, { unknownAccount: true });
  assert.equal(e.ip, '203.0.113.9');
  assert.doesNotMatch(JSON.stringify(e), /nobody|example\.com|Whatever123/);
}));

test('a reset request for an unknown address is recorded, without the address, and answers the same', () => withUnknownAccount(async (entries) => {
  const r = await callHandler(auth.forgotPassword, { email: 'nobody@example.com' });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['message', 'ok']);
  assert.equal(entries.length, 1);
  const e = entries[0];
  assert.equal(e.action, 'auth.password.reset.requested');
  assert.equal(e.actor, null);
  assert.deepEqual(e.metadata, { unknownAccount: true });
  assert.doesNotMatch(JSON.stringify(e), /nobody|example\.com/);
}));

test('the admin page counts these entries (same action names, address kept for the top list)', () => {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'adminSecurityController.js'), 'utf8');
  assert.match(src, /'auth\.login\.failed'/);
  assert.match(src, /'auth\.password\.reset\.requested'/);
});

// =============================================================
// END OF FILE: backend/tests/unknownAccountAudit.test.js
// PROJECT: Rotavo Motors
// =============================================================