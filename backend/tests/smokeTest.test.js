// =============================================================
// FILE: backend/tests/smokeTest.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the helpers inside scripts/smokeTest.js (cookie jar,
//   session, reporter, the localhost safety check) and its refusal to
//   run without a password or against a remote address. The script itself
//   needs a running API and database, so it is not run here.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { createJar, createSession, createReporter, isLocal, run } = require('../scripts/smokeTest');

test('cookie jar stores, replaces and removes cookies', () => {
  const jar = createJar();
  jar.store(['a=1; Path=/; HttpOnly', 'b=2; Path=/']);
  assert.equal(jar.header(), 'a=1; b=2');
  jar.store(['a=9; Path=/']);
  assert.equal(jar.header(), 'a=9; b=2');
  jar.store(['b=; Max-Age=0; Path=/']);
  assert.equal(jar.header(), 'a=9');
  jar.store(['a=x; Expires=Thu, 01 Jan 1970 00:00:00 GMT']);
  assert.equal(jar.header(), '');
  jar.store(['novalue', '=bad']);
  assert.equal(jar.header(), '');
});

test('session sends cookies, origin and the CSRF token on writes only', async () => {
  const seen = [];
  const fakeFetch = async (url, init) => {
    seen.push({ url, init });
    const headers = new Headers({ 'content-type': 'application/json' });
    headers.append('set-cookie', 'sid=abc; Path=/; HttpOnly');
    const body = url.endsWith('/auth/csrf') ? { csrfToken: 'tok1' } : url.endsWith('/auth/login') ? { user: { id: 1 }, csrfToken: 'tok2' } : { ok: true };
    return new Response(JSON.stringify(body), { status: 200, headers });
  };
  const s = createSession({ baseUrl: 'http://x/api', origin: 'http://localhost:5173', fetchImpl: fakeFetch });
  const r = await s.login('a@b.c', 'pw');
  assert.equal(r.status, 200);
  assert.equal(seen[0].init.headers['X-CSRF-Token'], undefined); // GET: no token
  assert.equal(seen[1].init.headers['X-CSRF-Token'], 'tok1');     // login POST carries the fetched token
  assert.equal(seen[1].init.headers.Origin, 'http://localhost:5173');
  await s.post('/x', {});
  assert.equal(seen[2].init.headers['X-CSRF-Token'], 'tok2');     // token replaced by the login answer
  assert.equal(seen[2].init.headers.Cookie, 'sid=abc');
  await s.post('/x', {}, { withCsrf: false });
  assert.equal(seen[3].init.headers['X-CSRF-Token'], undefined);
  await s.get('/y');
  assert.equal(seen[4].init.headers['X-CSRF-Token'], undefined);
});

test('session copes with an empty or non-JSON body', async () => {
  const s = createSession({ baseUrl: 'http://x', origin: 'o', fetchImpl: async () => new Response('<html>', { status: 502 }) });
  const r = await s.get('/z');
  assert.deepEqual(r, { status: 502, data: null });
});

test('reporter counts failures', () => {
  const lines = [];
  const t = createReporter((l) => lines.push(l));
  assert.equal(t.check('good', true), true);
  assert.equal(t.check('bad', false, 'why'), false);
  assert.equal(t.failed(), 1);
  assert.match(lines[1], /^FAIL {2}bad {2}-> why$/);
});

test('isLocal accepts only loopback addresses', () => {
  for (const u of ['http://localhost:5000/api', 'http://127.0.0.1/api', 'http://[::1]:5000/api']) assert.equal(isLocal(u), true, u);
  for (const u of ['https://rotavo-api.onrender.com/api', 'http://10.0.0.5/api', 'nonsense', '']) assert.equal(isLocal(u), false, u);
});

test('run refuses without a password and against a remote address', async () => {
  await assert.rejects(() => run({}, () => {}), /SMOKE_PASSWORD/);
  await assert.rejects(() => run({ SMOKE_PASSWORD: 'x', SMOKE_BASE_URL: 'https://rotavo-api.onrender.com/api' }, () => {}), /Refusing/);
});

// =============================================================
// END OF FILE: backend/tests/smokeTest.test.js
// PROJECT: Rotavo Motors
// =============================================================
