// =============================================================
// FILE: backend/tests/loggerRedaction.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The server log must never contain a secret, even when a developer
//   logs a whole object or an error whose message carries a connection
//   string. Fields are hidden by NAME (any capitals, anywhere in the
//   name) and secrets inside TEXT are blanked. Useful harmless details
//   (status numbers, error codes, storage keys) stay visible.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const logger = require('../src/utils/logger');

const redact = logger._redact;

test('fields with a sensitive word in their name are hidden, whatever the capitals', () => {
  const out = redact({
    password: 'p1', newPassword: 'p2', currentPassword: 'p3', passwordHash: 'h',
    refreshToken: 't1', csrfToken: 't2', accessToken: 't3', resetToken: 't4',
    S3_SECRET_KEY: 's1', MPESA_PASSKEY: 's2', SMTP_PASS: 's3', apiKey: 'k1', EXCHANGE_RATE_API_KEY: 'k2',
    Authorization: 'Bearer abc', 'Set-Cookie': 'a=b', cookie: 'a=b',
    MONGODB_URI: 'mongodb://u:p@h/db', mfaCode: '123456', otp: '1', backupCodes: ['a'],
    sessionId: 'sid', signature: 'sig', privateKey: 'pk', credentials: { a: 1 },
  });
  for (const [k, v] of Object.entries(out)) assert.equal(v, '[REDACTED]', k);
});

test('harmless diagnostic details stay visible', () => {
  const out = redact({ status: 502, code: 'ECONNREFUSED', key: 'vehicles/abc.webp', user: '65f', reason: 'timeout' });
  assert.deepEqual(out, { status: 502, code: 'ECONNREFUSED', key: 'vehicles/abc.webp', user: '65f', reason: 'timeout' });
});

test('secrets nested inside objects and lists are hidden', () => {
  const out = redact({ a: { b: [{ token: 'x', ok: 1 }] }, req: { body: { password: 'x', name: 'n' } } });
  assert.equal(out.a.b[0].token, '[REDACTED]');
  assert.equal(out.a.b[0].ok, 1);
  assert.equal(out.req.body.password, '[REDACTED]');
  assert.equal(out.req.body.name, 'n');
});

test('passwords inside connection strings and bearer tokens in text are blanked', () => {
  const out = redact({
    reason: 'connect failed mongodb+srv://admin:Sup3rSecret@cluster0.example.net/db?retryWrites=true',
    header: 'Bearer abcdefghijklmnop12345',
    redis: 'redis://:hunter2@host:6379',
    plain: 'nothing secret here',
  });
  assert.doesNotMatch(out.reason, /Sup3rSecret/);
  assert.match(out.reason, /mongodb\+srv:\/\/\[REDACTED\]@cluster0/);
  assert.doesNotMatch(out.header, /abcdefghijklmnop/);
  assert.equal(out.plain, 'nothing secret here');
});

test('an Error keeps its name and message but loses secrets and the stack', () => {
  const err = new Error('failed for mongodb://u:topsecret@db.example.net/x');
  const out = redact({ err });
  assert.equal(out.err.name, 'Error');
  assert.doesNotMatch(JSON.stringify(out), /topsecret/);
  assert.equal(out.err.stack, undefined);
});

test('the printed log line never contains the secrets (message and meta)', () => {
  const lines = [];
  const orig = [console.log, console.error];
  console.log = (l) => lines.push(l);
  console.error = (l) => lines.push(l);
  try {
    logger.info('db url mongodb://u:pw12345@host/x', { password: 'hunter22', nested: { refreshToken: 'rt-999' } });
    logger.error('boom', { err: new Error('postgres://a:b1b2b3@h/db') });
  } finally {
    [console.log, console.error] = orig;
  }
  const text = lines.join('\n');
  for (const secret of ['pw12345', 'hunter22', 'rt-999', 'b1b2b3']) assert.doesNotMatch(text, new RegExp(secret));
  assert.equal(lines.length, 2);
});

test('deeply nested or huge objects cannot hang the logger', () => {
  let deep = { v: 1 };
  for (let i = 0; i < 50; i += 1) deep = { next: deep };
  assert.ok(JSON.stringify(redact(deep)).includes('TOO DEEP'));
});

// =============================================================
// END OF FILE: backend/tests/loggerRedaction.test.js
// PROJECT: Rotavo Motors
// =============================================================