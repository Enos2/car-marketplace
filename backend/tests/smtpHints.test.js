// =============================================================
// FILE: backend/tests/smtpHints.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for services/smtpHints.js: the settings summary never reveals the
//   user name or password, and each common mail-server error maps to the
//   right plain-words fix.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { describeSmtp, explainSmtpError } = require('../src/services/smtpHints');

test('the settings summary shows whether secrets are set but never their values', () => {
  const text = describeSmtp({ SMTP_HOST: 'smtp.example.com', SMTP_PORT: 587, SMTP_USER: 'me@example.com', SMTP_PASS: 'TopSecret123', SMTP_SECURE: false, EMAIL_FROM: 'Rotavo <a@b.c>', ALERT_EMAIL: 'boss@example.com' }).join('\n');
  assert.ok(!/TopSecret123|me@example\.com|boss@example\.com/.test(text));
  assert.match(text, /SMTP_USER:   set/);
  assert.match(text, /SMTP_PASS:   set/);
  assert.match(text, /ALERT_EMAIL: set/);
  assert.match(text, /smtp\.example\.com/);
});

test('missing settings are shown as not set, and port hints appear', () => {
  const text = describeSmtp({}).join('\n');
  assert.match(text, /SMTP_HOST:   \(not set\)/);
  assert.match(text, /SMTP_PASS:   \(not set\)/);
  assert.match(describeSmtp({ SMTP_PORT: 465 }).join('\n'), /SMTP_SECURE=true/);
  assert.match(describeSmtp({ SMTP_PORT: 587 }).join('\n'), /SMTP_SECURE=false/);
});

test('a sign-in refusal explains app passwords, with a Gmail-specific line', () => {
  assert.match(explainSmtpError({ code: 'EAUTH', message: 'Invalid login' }, { SMTP_HOST: 'smtp.gmail.com' }), /app password/i);
  assert.match(explainSmtpError({ responseCode: 535, message: 'x' }, { SMTP_HOST: 'mail.example.com' }), /SMTP_USER and SMTP_PASS/);
});

test('network and TLS problems map to their own fix', () => {
  assert.match(explainSmtpError({ code: 'ECONNREFUSED', message: '' }), /SMTP_HOST and SMTP_PORT/);
  assert.match(explainSmtpError({ code: 'ENOTFOUND', message: '' }), /name was not found/);
  assert.match(explainSmtpError({ code: 'ETIMEDOUT', message: '' }), /did not answer in time/);
  assert.match(explainSmtpError({ code: 'ESOCKET', message: 'wrong version number' }), /SMTP_SECURE=true/);
  assert.match(explainSmtpError({ code: 'ECONNRESET', message: '' }), /465 = true/);
});

test('nodemailer wraps network errors, and the real reason is found in the message', () => {
  assert.match(explainSmtpError({ code: 'ESOCKET', message: 'connect ECONNREFUSED 127.0.0.1:1' }), /SMTP_HOST and SMTP_PORT/);
  assert.match(explainSmtpError({ code: 'ECONNECTION', message: 'getaddrinfo ENOTFOUND smtp.nope.test' }), /name was not found/);
  assert.match(explainSmtpError({ code: 'ESOCKET', message: 'getaddrinfo EAI_AGAIN smtp.nope.test' }), /name was not found/);
  assert.match(explainSmtpError({ code: 'ECONNECTION', message: 'connect ETIMEDOUT 10.0.0.1:587' }), /did not answer in time/);
});

test('address and spam rejections point to EMAIL_FROM, and unknown errors get a general hint', () => {
  assert.match(explainSmtpError({ code: 'EENVELOPE', message: '' }), /EMAIL_FROM/);
  assert.match(explainSmtpError({ responseCode: 554, message: '' }), /spam/);
  assert.match(explainSmtpError(new Error('???')), /each SMTP_ setting/);
  assert.match(explainSmtpError(null), /each SMTP_ setting/);
});

// =============================================================
// END OF FILE: backend/tests/smtpHints.test.js
// PROJECT: Rotavo Motors
// =============================================================