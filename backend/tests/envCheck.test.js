// =============================================================
// FILE: backend/tests/envCheck.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the pre-deploy settings check: what counts as an error and what
//   as a warning, that a clean production setup passes, and that a secret's
//   value never appears in the messages.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkEnv } = require('../src/services/envCheck');

const A = 'a1'.repeat(24);
const B = 'b2'.repeat(24);
const C = 'c3'.repeat(24);
const D = 'd4'.repeat(24);

const GOOD = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://user:pw@cluster0.example.mongodb.net/rotavo',
  JWT_ACCESS_SECRET: A,
  SESSION_SECRET: B,
  RECEIPT_SIGNED_URL_SECRET: C,
  MFA_ENCRYPTION_KEY: D,
  CLIENT_URL: 'https://rotavo-motors.web.app',
  COOKIE_SAMESITE: 'none',
  STORAGE_DRIVER: 's3',
  S3_BUCKET: 'b', S3_ACCESS_KEY: 'k', S3_SECRET_KEY: 's', S3_PUBLIC_BASE_URL: 'https://media.example.com',
  SMTP_HOST: 'smtp.example.com',
  ALERT_EMAIL: 'me@example.com',
  SUPPORT_EMAIL: 'help@example.com',
};

const keys = (list) => list.map((x) => x.key);

test('a complete production setup has no errors and no warnings', () => {
  const r = checkEnv(GOOD);
  assert.equal(r.production, true);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test('the example text from .env.example is an error', () => {
  const r = checkEnv({ ...GOOD, JWT_ACCESS_SECRET: 'replace-with-long-random-string' });
  assert.deepEqual(keys(r.errors), ['JWT_ACCESS_SECRET']);
  assert.match(r.errors[0].message, /example text/);
});

test('missing and short secrets are errors', () => {
  const r = checkEnv({ ...GOOD, JWT_ACCESS_SECRET: '', SESSION_SECRET: 'short' });
  assert.deepEqual(keys(r.errors).sort(), ['JWT_ACCESS_SECRET', 'SESSION_SECRET']);
});

test('a 20-character secret is only a warning, and equal secrets are warned about', () => {
  const r = checkEnv({ ...GOOD, JWT_ACCESS_SECRET: 'x'.repeat(20), SESSION_SECRET: 'x'.repeat(20) });
  assert.deepEqual(r.errors, []);
  assert.ok(keys(r.warnings).includes('JWT_ACCESS_SECRET'));
  assert.ok(r.warnings.some((w) => /same as JWT_ACCESS_SECRET/.test(w.message)));
});

test('a database on this computer is an error on a live server', () => {
  const r = checkEnv({ ...GOOD, MONGODB_URI: 'mongodb://localhost:27017/rotavo' });
  assert.deepEqual(keys(r.errors), ['MONGODB_URI']);
  assert.deepEqual(checkEnv({ ...GOOD, NODE_ENV: 'development', MONGODB_URI: 'mongodb://localhost:27017/rotavo' }).errors, []);
  assert.equal(checkEnv({ ...GOOD, MONGODB_URI: 'http://x' }).errors[0].key, 'MONGODB_URI');
  assert.equal(checkEnv({ ...GOOD, MONGODB_URI: '' }).errors[0].key, 'MONGODB_URI');
});

test('site address and cookie problems', () => {
  assert.equal(checkEnv({ ...GOOD, CLIENT_URL: '' }).errors[0].key, 'CLIENT_URL');
  const w = checkEnv({ ...GOOD, CLIENT_URL: 'http://rotavo-motors.web.app/', COOKIE_SAMESITE: 'lax' }).warnings;
  assert.ok(w.some((x) => /not https/.test(x.message)));
  assert.ok(w.some((x) => /slash/.test(x.message)));
  assert.ok(w.some((x) => x.key === 'COOKIE_SAMESITE'));
  assert.equal(checkEnv({ ...GOOD, COOKIE_SAMESITE: 'sideways' }).errors[0].key, 'COOKIE_SAMESITE');
});

test('s3 needs its settings; local is a warning on a live server', () => {
  const r = checkEnv({ ...GOOD, S3_BUCKET: '', S3_SECRET_KEY: '' });
  assert.equal(r.errors[0].key, 'STORAGE_DRIVER');
  assert.match(r.errors[0].message, /S3_BUCKET, S3_SECRET_KEY/);
  const local = checkEnv({ ...GOOD, STORAGE_DRIVER: 'local' });
  assert.deepEqual(local.errors, []);
  assert.ok(keys(local.warnings).includes('STORAGE_DRIVER'));
  assert.equal(checkEnv({ ...GOOD, STORAGE_DRIVER: 'ftp' }).errors[0].key, 'STORAGE_DRIVER');
});

test('email, alerts and payments', () => {
  const r = checkEnv({ ...GOOD, SMTP_HOST: '', ALERT_EMAIL: '' });
  assert.deepEqual(keys(r.warnings).sort(), ['ALERT_EMAIL', 'SMTP_HOST']);
  const none = checkEnv({ ...GOOD, SUPPORT_EMAIL: '' });
  assert.deepEqual(keys(none.warnings), ['SUPPORT_EMAIL']);
  assert.match(none.warnings[0].message, /Not set/);
  for (const bad of ['a@b.com, c@d.com', 'Help <a@b.com>', 'not an email']) {
    const w = checkEnv({ ...GOOD, SUPPORT_EMAIL: bad }).warnings;
    assert.deepEqual(keys(w), ['SUPPORT_EMAIL']);
    assert.match(w[0].message, /ignores it/);
  }
  assert.deepEqual(checkEnv({ ...GOOD, NODE_ENV: 'development', SUPPORT_EMAIL: '' }).warnings, [], 'not a development worry');
  assert.equal(checkEnv({ ...GOOD, PAYMENT_PROVIDER: 'mock' }).errors[0].key, 'PAYMENT_PROVIDER');
  assert.equal(checkEnv({ ...GOOD, PAYMENT_PROVIDER: 'stripe' }).errors[0].key, 'PAYMENT_PROVIDER');
  const mpesa = checkEnv({ ...GOOD, PAYMENT_PROVIDER: 'mpesa' });
  assert.deepEqual(mpesa.errors, []);
  assert.ok(mpesa.warnings.some((w) => /MPESA_CONSUMER_KEY/.test(w.message)));
});

test('the production flag can be forced and a development setup is calm', () => {
  assert.equal(checkEnv({ ...GOOD, NODE_ENV: 'development' }).production, false);
  assert.equal(checkEnv({ ...GOOD, NODE_ENV: 'development' }, { production: true }).production, true);
  const dev = checkEnv({ MONGODB_URI: 'mongodb://localhost/x', JWT_ACCESS_SECRET: A, SESSION_SECRET: B });
  assert.deepEqual(dev.errors, []);
  assert.deepEqual(dev.warnings, []);
  assert.deepEqual(checkEnv(undefined).errors.map((e) => e.key), ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'SESSION_SECRET']);
});

test('no message ever contains a secret value', () => {
  const secret = 'SuperSecretValue-1234567890';
  const r = checkEnv({ ...GOOD, JWT_ACCESS_SECRET: secret, SESSION_SECRET: secret, MONGODB_URI: 'mongodb://u:hunter2@localhost/x', S3_SECRET_KEY: '' });
  const all = JSON.stringify([...r.errors, ...r.warnings]);
  assert.ok(!all.includes(secret));
  assert.ok(!all.includes('hunter2'));
});

// =============================================================
// END OF FILE: backend/tests/envCheck.test.js
// PROJECT: Rotavo Motors
// =============================================================