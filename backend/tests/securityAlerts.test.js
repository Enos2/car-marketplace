// =============================================================
// FILE: backend/tests/securityAlerts.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Every handler that changes how an account is protected must tell the
//   owner by email and in the app. A source-level check: each listed
//   handler body must call sendSecurityAlert(), and the alert text must
//   not carry secrets (codes, tokens, passwords).
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'authController.js'), 'utf8');

function body(name) {
  const start = src.indexOf(`const ${name} = asyncHandler`);
  assert.ok(start >= 0, `${name} not found`);
  const next = src.indexOf('\nconst ', start + 10);
  const nextFn = src.indexOf('\nfunction ', start + 10);
  const ends = [next, nextFn, src.indexOf('\nmodule.exports', start)].filter((n) => n > 0);
  return src.slice(start, Math.min(...ends));
}

const MUST_ALERT = ['changePassword', 'resetPassword', 'mfaEnable', 'mfaDisable', 'mfaRegenerateBackupCodes'];

for (const name of MUST_ALERT) {
  test(`${name} tells the account owner`, () => {
    assert.match(body(name), /sendSecurityAlert\(/);
  });
}

test('alert texts never include codes, tokens or passwords', () => {
  const calls = src.match(/sendSecurityAlert\(user, [^\n]*\);/g) || [];
  assert.ok(calls.length >= 6, 'expected the alert calls to be found');
  for (const c of calls) {
    assert.doesNotMatch(c, /plain|token|password\b(?!\s+was)|req\.body|backupCodes\b/i, c);
  }
});

// =============================================================
// END OF FILE: backend/tests/securityAlerts.test.js
// PROJECT: Rotavo Motors
// =============================================================