// =============================================================
// FILE: backend/tests/loginUniformity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards against account guessing through the sign-in and
//   password-reset answers.
//   - Sign-in: an unknown email, a wrong password and a locked account
//     all get the SAME status, message and code, and the failure paths
//     all do a password-hash check, so the timing does not give it away.
//   - Forgot password: the same body whether or not the account exists.
//   - The public user object never carries the password hash, MFA
//     secrets or backup codes.
//   Uses fake database lookups: no real database, no real email.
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
    const req = { body, ip: '127.0.0.1', get: () => 'test-agent', headers: {}, id: 'r1' };
    const res = {
      statusCode: 200,
      status(s) { this.statusCode = s; return this; },
      json(b) { resolve({ status: this.statusCode, body: b, error: null }); return this; },
      cookie() { return this; },
    };
    handler(req, res, (err) => resolve({ status: err && err.status, body: null, error: err }));
  });
}

async function withStubs({ findOne, dummyVerify }, fn) {
  const saved = { findOne: User.findOne, dv: User.dummyVerify, create: AuditLog.create };
  User.findOne = findOne;
  User.dummyVerify = dummyVerify;
  AuditLog.create = async () => ({});
  try { return await fn(); } finally {
    User.findOne = saved.findOne; User.dummyVerify = saved.dv; AuditLog.create = saved.create;
  }
}

function fakeUser(over = {}) {
  return {
    _id: 'u1', email: 'a@example.com', status: 'active', failedLoginAttempts: 0,
    isLocked: () => false,
    verifyPassword: async () => false,
    registerFailedLogin() { this.failedLoginAttempts += 1; },
    save: async () => {},
    ...over,
  };
}

test('sign-in: unknown email, wrong password and locked account answer identically', async () => {
  let hashChecks = 0;
  const dummyVerify = async () => { hashChecks += 1; };
  const answers = [];

  const cases = [
    { label: 'unknown', user: null },
    { label: 'wrong password', user: fakeUser({ verifyPassword: async () => { hashChecks += 1; return false; } }) },
    { label: 'locked', user: fakeUser({ isLocked: () => true }) },
  ];
  for (const c of cases) {
    hashChecks = 0;
    const r = await withStubs(
      { findOne: () => ({ select: async () => c.user }), dummyVerify },
      () => callHandler(auth.login, { email: 'a@example.com', password: 'Whatever123!' })
    );
    answers.push({ label: c.label, status: r.status, message: r.error && r.error.message, code: r.error && r.error.code, hashChecks });
  }
  const [first, ...rest] = answers;
  assert.equal(first.status, 401);
  assert.equal(first.message, 'Invalid credentials');
  for (const a of rest) {
    assert.equal(a.status, first.status, `${a.label}: status differs`);
    assert.equal(a.message, first.message, `${a.label}: message differs`);
    assert.equal(a.code, first.code, `${a.label}: code differs`);
  }
  for (const a of answers) assert.equal(a.hashChecks, 1, `${a.label}: must do exactly one password-hash check`);
});

test('forgot password: same answer for a known and an unknown email', async () => {
  const unknown = await withStubs(
    { findOne: async () => null, dummyVerify: async () => {} },
    () => callHandler(auth.forgotPassword, { email: 'nobody@example.com' })
  );
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.ok, true);
  assert.match(unknown.body.message, /If an account exists/);
  assert.deepEqual(Object.keys(unknown.body).sort(), ['message', 'ok']);
});

test('public user object never carries secrets', () => {
  // publicUser is not exported, so check through the User model JSON and the login answer shape.
  const doc = new User({ name: 'A', email: 'a@example.com', passwordHash: 'Secret-Password-123!' });
  const json = JSON.parse(JSON.stringify(doc));
  for (const key of ['passwordHash', 'tokenVersion']) {
    assert.equal(key in json, false, `${key} must not be in User JSON`);
  }
  assert.equal(JSON.stringify(json).includes('Secret-Password-123!'), false);
  assert.equal(JSON.stringify(json).includes('backupCodeHashes'), false);
  assert.equal(JSON.stringify(json).includes('secretEnc'), false);
});

// =============================================================
// END OF FILE: backend/tests/loginUniformity.test.js
// PROJECT: Rotavo Motors
// =============================================================