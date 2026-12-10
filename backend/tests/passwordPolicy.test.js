// =============================================================
// FILE: backend/tests/passwordPolicy.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the password policy: common passwords and their usual disguises
//   are refused, runs and repeats are refused, the email name and the person's
//   name may not appear in it, good passwords still pass, and the sign-up,
//   change and reset rules really use it.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { weakReason } = require('../src/services/passwordPolicy');
const rules = require('../src/validators/authValidators');

test('well-known passwords and their disguises are refused', () => {
  for (const pw of ['Password123', 'Password123!', 'P@ssw0rd2026', 'Qwerty12345', 'Welcome2026!', 'Admin12345', 'Rotavo2026!', 'Nairobi12345',
    'iloveyou123A', 'Letmein2026', 'Mpesa123456', 'Passw0rd!!!!']) {
    assert.ok(weakReason(pw), pw);
  }
});

test('keyboard runs, alphabet runs and repeats are refused', () => {
  for (const pw of ['Abcdefgh123', 'Qwertyuiop12', 'Zyxwvutsrq1', 'Aaaaaaaaaa1', 'AAAAAAAAAAa1']) {
    assert.ok(weakReason(pw), pw);
  }
});

test('the email name and the person’s name may not be inside the password', () => {
  assert.match(weakReason('Amina.Wanjiku2026x', { email: 'amina.wanjiku@x.com' }) || '', /email name/);
  assert.match(weakReason('Xx-wanjiku-7391-Qz', { name: 'Grace Wanjiku' }) || '', /name/);
  assert.equal(weakReason('Xx-Kz-7391-Qzmp', { email: 'jo@x.com', name: 'Jo Li' }), null); // short parts are ignored
});

test('good passwords pass', () => {
  for (const pw of ['Tr4veling-Zebra-91', 'blue.Giraffe.Runs.2026', 'Kijiji!Maji7Taa42', 'Xk9#mQ2$vL7pRt']) {
    assert.equal(weakReason(pw, { email: 'someone@x.com', name: 'Some One' }), null, pw);
  }
});

test('junk input is safe', () => {
  assert.doesNotThrow(() => weakReason(undefined));
  assert.doesNotThrow(() => weakReason(null, null || {}));
  assert.equal(weakReason('', {}), null); // length is checked by the other rules
});

async function failures(ruleList, body) {
  const req = { body };
  for (const r of ruleList) await r.run(req);
  const { validationResult } = require('express-validator');
  return validationResult(req).array().map((e) => e.msg);
}

test('sign-up refuses a weak password and accepts a strong one', async () => {
  const base = { name: 'Grace Wanjiku', email: 'grace@example.com' };
  assert.ok((await failures(rules.registerRules, { ...base, password: 'Password123' })).some((m) => /too common/.test(m)));
  assert.ok((await failures(rules.registerRules, { ...base, password: 'Grace2026Maji!' })).some((m) => /email name/.test(m)));
  assert.deepEqual(await failures(rules.registerRules, { ...base, password: 'Tr4veling-Zebra-91' }), []);
});

test('password change and reset use the same policy; login does not (so old passwords still work)', async () => {
  assert.ok((await failures(rules.changePasswordRules, { currentPassword: 'x', newPassword: 'Welcome2026!' })).some((m) => /too common/.test(m)));
  assert.ok((await failures(rules.resetPasswordRules, { token: 'a'.repeat(30), password: 'Qwerty12345' })).some((m) => /too common/.test(m)));
  assert.deepEqual(await failures(rules.loginRules, { email: 'a@b.com', password: 'Password123' }), []);
});

// =============================================================
// END OF FILE: backend/tests/passwordPolicy.test.js
// PROJECT: Rotavo Motors
// =============================================================