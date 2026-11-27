// =============================================================
// FILE: backend/tests/createAdmin.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the first-admin script's pure helpers: argument
//   parsing, the admin password rule, and password generation.
//   (The script itself only runs when started from the command line.)
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, checkAdminPassword, generatePassword, ADMIN_PASSWORD_MIN } = require('../scripts/createAdmin');

test('parseArgs: reads email, name and the promote flag', () => {
  assert.deepEqual(parseArgs(['--email', ' Boss@Example.COM ', '--name', 'Enos K']), {
    email: 'boss@example.com', name: 'Enos K', promote: false,
  });
  assert.equal(parseArgs(['--email', 'a@b.co', '--promote']).promote, true);
});

test('parseArgs: defaults and missing values are safe', () => {
  assert.deepEqual(parseArgs([]), { email: '', name: 'Rotavo Admin', promote: false });
  assert.equal(parseArgs(['--email']).email, '');
});

test('parseArgs: a password flag is NOT supported (it would leak into shell history)', () => {
  const out = parseArgs(['--email', 'a@b.co', '--password', 'Secret12345678']);
  assert.equal(Object.prototype.hasOwnProperty.call(out, 'password'), false);
});

test('checkAdminPassword: needs 14+ characters, upper, lower and a number', () => {
  assert.deepEqual(checkAdminPassword('GoodPassword1234'), []);
  assert.ok(checkAdminPassword('Short1a').some((p) => /14 characters/.test(p)));
  assert.ok(checkAdminPassword('alllowercase12345').some((p) => /uppercase/.test(p)));
  assert.ok(checkAdminPassword('ALLUPPERCASE12345').some((p) => /lowercase/.test(p)));
  assert.ok(checkAdminPassword('NoNumbersInHereAtAll').some((p) => /number/.test(p)));
  assert.ok(checkAdminPassword('A1a'.repeat(50)).some((p) => /at most 128/.test(p)));
  assert.ok(checkAdminPassword(undefined).length > 0);
  assert.equal(ADMIN_PASSWORD_MIN, 14);
});

test('generatePassword: always passes the rule, has no look-alike characters, and is random', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const p = generatePassword();
    assert.equal(p.length, 20);
    assert.deepEqual(checkAdminPassword(p), []);
    assert.doesNotMatch(p, /[IlO01]/); // characters that are easy to misread when typed by hand
    seen.add(p);
  }
  assert.equal(seen.size, 200);
});

// =============================================================
// END OF FILE: backend/tests/createAdmin.test.js
// =============================================================
