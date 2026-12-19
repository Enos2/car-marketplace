// =============================================================
// FILE: backend/tests/passwordBreach.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The breached-password check: only a 5-character fingerprint prefix is
//   ever sent, a match is refused, "padding" lines are ignored, any
//   failure (timeout, error, odd answer) lets the password through, it
//   does nothing when switched off, and sign-up, password change and
//   password reset all call it (reset BEFORE the emailed link is used up).
//   No internet is used: the lookup is replaced by a fake.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { assertNotBreached, breachCount, _internal } = require('../src/services/passwordBreachService');

const sha = (p) => crypto.createHash('sha1').update(p).digest('hex').toUpperCase();

/** A fake range service that knows the given passwords. */
function fakeService(known = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const prefix = url.slice(_internal.RANGE_URL.length);
    const lines = [];
    for (const [pw, n] of Object.entries(known)) {
      const h = sha(pw);
      if (h.startsWith(prefix)) lines.push(`${h.slice(5)}:${n}`);
    }
    lines.push('0000000000000000000000000000000000A:0'); // padding line
    lines.push('1111111111111111111111111111111111B:7');
    return { ok: true, text: async () => lines.join('\r\n') };
  };
  return { fetchImpl, calls };
}

test('the fingerprint is the standard upper-case SHA-1', () => {
  assert.equal(_internal.fingerprint('password'), '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
});

test('only the first 5 characters of the fingerprint are sent, never the password', async () => {
  const { fetchImpl, calls } = fakeService({ 'correct horse battery': 12 });
  await breachCount('correct horse battery', { fetchImpl });
  assert.equal(calls.length, 1);
  const hash = sha('correct horse battery');
  assert.equal(calls[0].url, _internal.RANGE_URL + hash.slice(0, 5));
  assert.ok(!calls[0].url.includes('correct'));
  assert.ok(!JSON.stringify(calls[0].init.headers).includes('correct'));
  assert.equal(calls[0].init.headers['Add-Padding'], 'true');
});

test('a password found in the list is refused with a clear message and code', async () => {
  const { fetchImpl } = fakeService({ 'Summer2020!': 4021 });
  await assert.rejects(assertNotBreached('Summer2020!', { enabled: true, fetchImpl }), (err) => {
    assert.equal(err.statusCode || err.status, 400);
    assert.equal(err.code, 'PASSWORD_BREACHED');
    assert.match(err.message, /data breach/);
    return true;
  });
});

test('a password that is not in the list, or only a padding line, is accepted', async () => {
  const { fetchImpl } = fakeService({});
  await assertNotBreached('a-long-unique-passphrase-xyz-42', { enabled: true, fetchImpl });
  const { count } = await breachCount('a-long-unique-passphrase-xyz-42', { fetchImpl });
  assert.equal(count, 0);
});

test('failures let the password through: error answer, network error, odd body, timeout', async () => {
  const bad = [
    async () => ({ ok: false, text: async () => '' }),
    async () => { throw new Error('network down'); },
    async () => ({ ok: true, text: async () => 12345 }),
    async () => null,
    (url, init) => new Promise((_, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); }),
  ];
  for (const fetchImpl of bad) {
    await assertNotBreached('Summer2020!', { enabled: true, fetchImpl, timeoutMs: 30 });
    const r = await breachCount('Summer2020!', { fetchImpl, timeoutMs: 30 });
    assert.equal(r.unknown, true);
  }
});

test('when switched off, or given no password, nothing is looked up', async () => {
  const { fetchImpl, calls } = fakeService({ 'Summer2020!': 1 });
  await assertNotBreached('Summer2020!', { enabled: false, fetchImpl });
  await assertNotBreached('', { enabled: true, fetchImpl });
  await assertNotBreached(undefined, { enabled: true, fetchImpl });
  assert.equal(calls.length, 0);
});

test('by default it is off outside production (tests and development never call the internet)', async () => {
  const env = require('../src/config/env');
  assert.equal(env.PASSWORD_BREACH_CHECK, false);
  await assertNotBreached('Summer2020!'); // would throw if it were on and the lookup ran
});

test('sign-up, password change and password reset all call the check; reset does it before using the link', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'authController.js'), 'utf8');
  const body = (name) => {
    const start = src.indexOf(`const ${name} = asyncHandler`);
    assert.ok(start >= 0, `${name} not found`);
    const end = src.indexOf('\n});', start);
    return src.slice(start, end);
  };
  assert.match(body('register'), /await assertNotBreached\(password\)/);
  assert.match(body('changePassword'), /await assertNotBreached\(newPassword\)/);
  const reset = body('resetPassword');
  assert.ok(reset.indexOf('assertNotBreached(password)') > -1);
  assert.ok(reset.indexOf('assertNotBreached(password)') < reset.indexOf('consumeToken('), 'must run before the link is used up');
  assert.ok(body('register').indexOf('assertNotBreached') < body('register').indexOf('User.create('), 'sign-up must check before creating the account');
});

test('the setting is listed in .env.example', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', '.env.example'), 'utf8'), /PASSWORD_BREACH_CHECK/);
});

// =============================================================
// END OF FILE: backend/tests/passwordBreach.test.js
// PROJECT: Rotavo Motors
// =============================================================