// =============================================================
// FILE: backend/tests/apiClient.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the server-side HTTP client (services/api.js): URL and
//   host rules, private-address (SSRF) refusal, redirects, timeouts,
//   size cap, retries and error shaping. No real network is used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, isPrivateAddress } = require('../src/services/api');

const PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }];
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function make(fetchImpl, extra = {}) {
  return createClient({ baseUrl: 'https://api.example.com/v1', fetchImpl, lookup: PUBLIC, sleep: async () => {}, ...extra });
}

test('isPrivateAddress covers loopback, LAN, metadata and IPv6 forms', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'not-an-ip', '']) {
    assert.equal(isPrivateAddress(a), true, a);
  }
  for (const a of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(a), false, a);
  }
});

test('GET builds the URL, adds the query and parses JSON', async () => {
  let seen;
  const client = make(async (url, init) => { seen = { url, init }; return json({ ok: 1 }); });
  const out = await client.get('rates', { query: { base: 'USD', skip: undefined, n: 5 } });
  assert.deepEqual(out.data, { ok: 1 });
  assert.equal(seen.url, 'https://api.example.com/v1/rates?base=USD&n=5');
  assert.equal(seen.init.redirect, 'manual');
  assert.equal(seen.init.method, 'GET');
  assert.equal(seen.init.headers.Accept, 'application/json');
});

test('POST sends JSON with a content type', async () => {
  let seen;
  const client = make(async (url, init) => { seen = init; return json({ id: 1 }, 201); });
  const out = await client.post('/charge', { json: { amount: 5 } });
  assert.equal(out.status, 201);
  assert.equal(seen.body, '{"amount":5}');
  assert.equal(seen.headers['Content-Type'], 'application/json');
});

test('refuses http, other hosts, credentials in the URL and private addresses', async () => {
  const never = async () => { throw new Error('must not be called'); };
  const client = make(never);
  for (const path of ['http://api.example.com/x', 'https://evil.example.net/x', 'https://user:pw@api.example.com/x']) {
    await assert.rejects(() => client.get(path), { status: 502, code: 'UPSTREAM_BLOCKED' }, path);
  }
  const ipClient = createClient({ baseUrl: 'https://169.254.169.254/', fetchImpl: never, lookup: PUBLIC });
  await assert.rejects(() => ipClient.get('/latest/meta-data'), { code: 'UPSTREAM_BLOCKED' });

  // the name resolves to a private address (DNS rebinding style)
  const rebind = make(never, { lookup: async () => [{ address: '10.0.0.5', family: 4 }] });
  await assert.rejects(() => rebind.get('/x'), { code: 'UPSTREAM_BLOCKED' });
  // one private address among public ones is enough to refuse
  const mixed = make(never, { lookup: async () => [{ address: '93.184.216.34' }, { address: '127.0.0.1' }] });
  await assert.rejects(() => mixed.get('/x'), { code: 'UPSTREAM_BLOCKED' });
  // allowPrivate switches the guard off (local development only)
  const dev = make(async () => json({ ok: true }), { lookup: async () => [{ address: '127.0.0.1' }], allowPrivate: true });
  assert.deepEqual((await dev.get('/x')).data, { ok: true });
});

test('allowedHosts lets a client call a second named host', async () => {
  const client = make(async () => json({ ok: true }), { allowedHosts: ['api.example.com', 'cdn.example.com'] });
  assert.deepEqual((await client.get('https://cdn.example.com/y')).data, { ok: true });
});

test('a redirect is an error, never followed', async () => {
  const client = make(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }));
  await assert.rejects(() => client.get('/x'), { code: 'UPSTREAM_REDIRECT' });
});

test('GET retries on 503 then succeeds; POST is not retried unless idempotent', async () => {
  let calls = 0;
  const flaky = make(async () => { calls += 1; return calls < 3 ? json({}, 503) : json({ ok: true }); });
  assert.deepEqual((await flaky.get('/x')).data, { ok: true });
  assert.equal(calls, 3);

  calls = 0;
  const post = make(async () => { calls += 1; return json({}, 503); });
  await assert.rejects(() => post.post('/pay', { json: {} }), { status: 502 });
  assert.equal(calls, 1);

  calls = 0;
  const idem = make(async () => { calls += 1; return calls < 2 ? json({}, 502) : json({ ok: true }); });
  assert.deepEqual((await idem.post('/pay', { json: {}, idempotent: true })).data, { ok: true });
  assert.equal(calls, 2);
});

test('retries stop after the limit, with growing waits', async () => {
  const waits = [];
  let calls = 0;
  const client = make(async () => { calls += 1; throw new TypeError('fetch failed'); }, { retries: 2, backoffMs: 100, sleep: async (ms) => { waits.push(ms); } });
  await assert.rejects(() => client.get('/x'), { status: 502, code: 'UPSTREAM_ERROR' });
  assert.equal(calls, 3);
  assert.deepEqual(waits, [100, 200]);
});

test('a 4xx answer is not retried and its body never leaks into the message', async () => {
  let calls = 0;
  const client = make(async () => { calls += 1; return json({ secret: 'api key sk_live_123' }, 401); });
  await assert.rejects(() => client.get('/x'), (err) => {
    assert.equal(err.status, 502);
    assert.equal(err.upstreamStatus, 401);
    assert.ok(!err.message.includes('sk_live'));
    return true;
  });
  assert.equal(calls, 1);
});

test('timeout becomes 504 UPSTREAM_TIMEOUT', async () => {
  const hang = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); });
  });
  const client = make(hang, { timeoutMs: 20, retries: 0 });
  await assert.rejects(() => client.get('/x'), { status: 504, code: 'UPSTREAM_TIMEOUT' });
});

test('an oversized response is refused, by header and by streamed size', async () => {
  const byHeader = make(async () => new Response('{}', { status: 200, headers: { 'content-length': '5000' } }), { maxBytes: 1000 });
  await assert.rejects(() => byHeader.get('/x'), { code: 'UPSTREAM_TOO_LARGE' });

  const big = JSON.stringify({ pad: 'x'.repeat(5000) });
  const streamed = make(async () => new Response(big, { status: 200 }), { maxBytes: 1000 });
  await assert.rejects(() => streamed.get('/x'), { code: 'UPSTREAM_TOO_LARGE' });
});

test('invalid JSON and empty bodies are handled', async () => {
  const bad = make(async () => new Response('<html>oops</html>', { status: 200 }));
  await assert.rejects(() => bad.get('/x'), { code: 'UPSTREAM_BAD_RESPONSE' });
  const empty = make(async () => new Response(null, { status: 204 }));
  assert.equal((await empty.get('/x')).data, null);
});

test('createClient needs a baseUrl', () => {
  assert.throws(() => createClient({}), /baseUrl/);
});

// =============================================================
// END OF FILE: backend/tests/apiClient.test.js
// PROJECT: Rotavo Motors
// =============================================================
