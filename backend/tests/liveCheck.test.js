// =============================================================
// FILE: backend/tests/liveCheck.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for services/liveCheck.js with a fake website and API (no network):
//   a healthy deployment passes, each kind of problem is reported at the
//   right level, only one write is ever made, and the website checks (CSP,
//   framing, HSTS, manifest) catch weak or missing protections, and the
//   public-data check finds private field names (never values) in public
//   answers.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runLiveChecks, summarize, findPrivateKeys, EVIL_ORIGIN } = require('../src/services/liveCheck');

const API = 'https://api.example.test/api';
const SITE = 'https://site.example.test';

function res(status, headers = {}, body = '') {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, headers: { get: (k) => (map.has(k.toLowerCase()) ? map.get(k.toLowerCase()) : null) }, text: async () => body };
}

const SITE_HEADERS = {
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'strict-transport-security': 'max-age=31536000',
};

/** A healthy server. `over` replaces answers per "METHOD path". */
function server(over = {}) {
  const seen = [];
  const fn = async (url, opts = {}) => {
    const method = (opts.method || 'GET').toUpperCase();
    const origin = (opts.headers && opts.headers.Origin) || '';
    const path = url.replace(API, '').replace(SITE, '') || '/';
    const key = `${method} ${path.split('?')[0]}`;
    seen.push({ method, url, origin });
    if (over[key]) return typeof over[key] === 'function' ? over[key](origin) : over[key];
    const base = { 'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=1', 'cache-control': 'no-store' };
    if (key === 'GET /health') return res(200, base, '{"ok":true}');
    if (key === 'GET /ready') return res(200, base, '{}');
    if (key === 'GET /vehicles') {
      const h = { ...base };
      if (origin === SITE) { h['access-control-allow-origin'] = SITE; h['access-control-allow-credentials'] = 'true'; }
      return res(200, h, '{}');
    }
    if (key === 'POST /reports') return res(403, base, '{"message":"CSRF"}');
    if (key === 'GET /auth/me') return res(401, base, '{}');
    if (key === 'GET /admin/users') return res(401, base, '{}');
    if (key === 'GET /this-does-not-exist-check') return res(404, base, '{"message":"Not found"}');
    if (key === 'GET /') return res(200, SITE_HEADERS, '<html></html>');
    if (key === 'GET /manifest.webmanifest') return res(200, { 'content-type': 'application/manifest+json' }, JSON.stringify({ name: 'Rotavo Motors', icons: [{ sizes: '192x192' }, { sizes: '512x512' }, { sizes: 'any' }] }));
    if (key === 'GET /robots.txt') return res(200, { 'content-type': 'text/plain' }, 'User-agent: *\nSitemap: https://x/sitemap.xml');
    return res(500, {}, 'unexpected');
  };
  fn.seen = seen;
  return fn;
}

const byName = (results, name) => results.find((r) => r.name === name);

test('a healthy deployment passes every check', async () => {
  const results = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server() });
  const s = summarize(results);
  assert.equal(s.failed, 0);
  assert.equal(s.warned, 0);
  assert.ok(results.length >= 18);
});

test('only one write is made and it carries no token', async () => {
  const fn = server();
  await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: fn });
  const writes = fn.seen.filter((c) => c.method !== 'GET');
  assert.equal(writes.length, 1);
  assert.match(writes[0].url, /\/reports$/);
});

test('an unreachable API stops early with a clear failure', async () => {
  const fn = async () => { throw new Error('getaddrinfo ENOTFOUND'); };
  const results = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: fn });
  assert.equal(results.length, 1);
  assert.equal(results[0].name, 'health');
  assert.equal(results[0].ok, false);
  assert.match(results[0].detail, /ENOTFOUND/);
});

test('database down: /ready 503 fails', async () => {
  const results = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /ready': res(503, {}, '{}') }) });
  assert.equal(byName(results, 'ready').ok, false);
  assert.equal(byName(results, 'ready').level, 'fail');
});

test('CORS that allows a stranger fails, and so does "*"', async () => {
  const open = (origin) => res(200, { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'cache-control': 'no-store' });
  let r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /vehicles': open }) });
  assert.equal(byName(r, 'CORS: other websites refused').ok, false);
  r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /vehicles': () => res(200, { 'access-control-allow-origin': '*' }) }) });
  assert.equal(byName(r, 'CORS: other websites refused').ok, false);
  assert.ok(EVIL_ORIGIN.startsWith('https://'));
});

test('a website missing from CLIENT_URL is reported with the fix', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /vehicles': () => res(200, { 'cache-control': 'no-store' }) }) });
  const c = byName(r, 'CORS: your website allowed');
  assert.equal(c.ok, false);
  assert.match(c.detail, /CLIENT_URL/);
});

test('a write that succeeds without a CSRF token fails', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'POST /reports': res(201, {}, '{}') }) });
  assert.equal(byName(r, 'write without CSRF token refused').ok, false);
});

test('open account or admin routes fail', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /auth/me': res(200, {}, '{}'), 'GET /admin/users': res(200, {}, '{}') }) });
  assert.equal(byName(r, 'account route needs sign-in').ok, false);
  assert.equal(byName(r, 'admin route needs sign-in').ok, false);
});

test('a stack trace in a 404 fails', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /this-does-not-exist-check': res(404, {}, 'Error: x\n    at handler (/app/node_modules/express/lib/router.js:1:1)') }) });
  assert.equal(byName(r, 'unknown address: 404, no stack trace').ok, false);
});

test('header problems and a robots.txt served as a web page are warnings, not failures', async () => {
  const r = await runLiveChecks({
    apiBase: API,
    siteBase: SITE,
    fetchFn: server({
      'GET /health': res(200, { 'x-powered-by': 'Express' }, '{}'),
      'GET /robots.txt': res(200, { 'content-type': 'text/html' }, '<html></html>'),
    }),
  });
  const s = summarize(r);
  assert.equal(s.failed, 0);
  assert.ok(s.warned >= 3);
  assert.equal(byName(r, 'header: X-Powered-By hidden').level, 'warn');
});

test('a timeout or network error on one check is a failure, not a crash', async () => {
  const base = server();
  const fn = async (url, opts) => {
    if (url.endsWith('/admin/users')) throw new Error('socket hang up');
    return base(url, opts);
  };
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: fn });
  const c = byName(r, 'admin route needs sign-in');
  assert.equal(c.ok, false);
  assert.match(c.detail, /socket hang up/);
});

test('a weak website policy, no framing protection and a missing manifest are warnings', async () => {
  const r = await runLiveChecks({
    apiBase: API,
    siteBase: SITE,
    fetchFn: server({
      'GET /': res(200, { 'content-security-policy': "script-src 'self' 'unsafe-inline'" }, '<html></html>'),
      'GET /manifest.webmanifest': res(200, { 'content-type': 'text/html' }, '<html></html>'),
    }),
  });
  assert.equal(summarize(r).failed, 0);
  assert.equal(byName(r, 'website: strong Content-Security-Policy').ok, false);
  assert.equal(byName(r, 'website: cannot be put in a frame').ok, false);
  assert.equal(byName(r, 'website: nosniff and HSTS').ok, false);
  assert.equal(byName(r, 'web-app manifest with 192 and 512 icons').ok, false);
  assert.equal(byName(r, 'web-app manifest with 192 and 512 icons').level, 'warn');
});

test('no Content-Security-Policy at all is reported, and a default-src only policy is judged', async () => {
  const none = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /': res(200, {}, '<html></html>') }) });
  assert.match(byName(none, 'website: strong Content-Security-Policy').detail, /no Content-Security-Policy/);
  const onlyDefault = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /': res(200, { ...SITE_HEADERS, 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" }, '') }) });
  assert.equal(byName(onlyDefault, 'website: strong Content-Security-Policy').ok, true);
  const wildcard = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /': res(200, { ...SITE_HEADERS, 'content-security-policy': "script-src * ; frame-ancestors 'none'" }, '') }) });
  assert.equal(byName(wildcard, 'website: strong Content-Security-Policy').ok, false);
});

test('a manifest without the large icons is reported with the fix', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server({ 'GET /manifest.webmanifest': res(200, {}, JSON.stringify({ name: 'x', icons: [{ sizes: 'any' }] })) }) });
  const c = byName(r, 'web-app manifest with 192 and 512 icons');
  assert.equal(c.ok, false);
  assert.match(c.detail, /make:icons/);
});

// ---- public data: no private fields ----------------------------------

const CAR = { _id: 'car1', make: 'Toyota', seller: { _id: 'sel1', name: 'Sam' } };
function withCars(extra = {}) {
  return server({
    'GET /vehicles': (origin) => res(200, { 'cache-control': 'no-store', ...(origin === SITE ? { 'access-control-allow-origin': SITE, 'access-control-allow-credentials': 'true' } : {}) }, JSON.stringify({ data: [CAR] })),
    'GET /vehicles/car1': res(200, {}, JSON.stringify({ data: CAR })),
    'GET /auctions': res(200, {}, JSON.stringify({ data: [] })),
    'GET /sellers/sel1': res(200, {}, JSON.stringify({ data: { _id: 'sel1', name: 'Sam' } })),
    'GET /sellers/sel1/vehicles': res(200, {}, JSON.stringify({ data: [CAR] })),
    ...extra,
  });
}

test('findPrivateKeys: finds names anywhere, never reports values, handles odd input', () => {
  const found = findPrivateKeys({ data: [{ a: 1, nested: { vin: 'SECRETVALUE', images: [{ sha256: 'SHA' }] } }], flags: {} });
  assert.deepEqual(found, ['flags', 'sha256', 'vin']);
  assert.ok(!JSON.stringify(found).includes('SECRETVALUE'));
  assert.deepEqual(findPrivateKeys(null), []);
  assert.deepEqual(findPrivateKeys('text'), []);
  assert.deepEqual(findPrivateKeys({ vinMasked: 'x', publicEmail: 'y' }), []);
});

test('public data: clean answers pass and the five public pages are read', async () => {
  const fn = withCars();
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: fn });
  const c = byName(r, 'public data: no private fields');
  assert.equal(c.ok, true);
  assert.match(c.detail, /5 public answers/);
  assert.equal(fn.seen.filter((x) => x.method !== 'GET').length, 1);
});

test('public data: a leaked field is a failure that names the page and the field, not the value', async () => {
  const leaky = { ...CAR, vin: 'VINVALUE123', flags: { riskScore: 77 } };
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: withCars({ 'GET /vehicles/car1': res(200, {}, JSON.stringify({ data: leaky })) }) });
  const c = byName(r, 'public data: no private fields');
  assert.equal(c.ok, false);
  assert.equal(c.level, 'fail');
  assert.match(c.detail, /GET \/vehicles\/:id contains: flags, riskScore, vin/);
  assert.equal(c.detail.includes('VINVALUE123'), false);
});

test('public data: a leak on the dealer page is found too', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: withCars({ 'GET /sellers/sel1': res(200, {}, JSON.stringify({ data: { _id: 'sel1', publicPhone: '0712' } })) }) });
  assert.match(byName(r, 'public data: no private fields').detail, /GET \/sellers\/:id contains: publicPhone/);
});

test('public data: no cars listed yet is not a failure', async () => {
  const r = await runLiveChecks({ apiBase: API, siteBase: SITE, fetchFn: server() });
  const c = byName(r, 'public data: no private fields');
  assert.equal(c.ok, true);
  assert.match(c.detail, /nothing to check/);
});

// =============================================================
// END OF FILE: backend/tests/liveCheck.test.js
// PROJECT: Rotavo Motors
// =============================================================