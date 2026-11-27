// =============================================================
// FILE: backend/tests/appSecurity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   End-to-end tests of the HTTP security layer in app.js, using
//   the real Express app on a random local port (no database
//   needed): security headers, CORS allow-list, CSRF Origin check
//   and double-submit token, malformed bodies, and static-file
//   path traversal.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');

const GOOD_ORIGIN = 'https://rotavo-motors.web.app';
const EVIL_ORIGIN = 'https://evil.example';

let server;
let base;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  server.close();
});

/** Pull "name=value" out of the response's Set-Cookie headers. */
function cookieValue(res, name) {
  const all = res.headers.getSetCookie();
  const hit = all.find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0].slice(name.length + 1) : null;
}

async function getCsrf() {
  const res = await fetch(`${base}/api/auth/csrf`, { headers: { Origin: GOOD_ORIGIN } });
  const body = await res.json();
  return { token: body.csrfToken, cookie: cookieValue(res, 'rm_csrf'), res };
}

test('security headers are present and nothing leaks the framework', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.match(res.headers.get('permissions-policy'), /camera=\(\)/);
  const body = await res.json();
  assert.equal(body.uptime, undefined);
});

test('CORS: allowed origin is echoed with credentials, others get nothing', async () => {
  const good = await fetch(`${base}/api/health`, { headers: { Origin: GOOD_ORIGIN } });
  assert.equal(good.headers.get('access-control-allow-origin'), GOOD_ORIGIN);
  assert.equal(good.headers.get('access-control-allow-credentials'), 'true');

  const evil = await fetch(`${base}/api/health`, { headers: { Origin: EVIL_ORIGIN } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);

  const preflight = await fetch(`${base}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: EVIL_ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-csrf-token',
    },
  });
  assert.equal(preflight.headers.get('access-control-allow-origin'), null);
});

test('GET /api/auth/csrf issues a token and an HttpOnly cookie', async () => {
  const { token, cookie, res } = await getCsrf();
  assert.ok(token && token.length >= 30);
  assert.ok(cookie && cookie.length === 64, 'cookie holds an HMAC, not the token itself');
  assert.notEqual(cookie, token);
  const raw = res.headers.getSetCookie().find((c) => c.startsWith('rm_csrf='));
  assert.match(raw, /HttpOnly/i);
});

test('POST without a CSRF token is refused', async () => {
  const res = await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'CSRF_INVALID');
});

test('POST from a disallowed Origin is refused even with a valid token', async () => {
  const { token, cookie } = await getCsrf();
  const res = await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Origin: EVIL_ORIGIN,
      'Content-Type': 'application/json',
      'X-CSRF-Token': token,
      Cookie: `rm_csrf=${cookie}`,
    },
    body: '{}',
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'ORIGIN_NOT_ALLOWED');
});

test('POST with a token that does not match the cookie is refused', async () => {
  const a = await getCsrf();
  const b = await getCsrf();
  const res = await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Origin: GOOD_ORIGIN,
      'Content-Type': 'application/json',
      'X-CSRF-Token': a.token,
      Cookie: `rm_csrf=${b.cookie}`,
    },
    body: '{}',
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, 'CSRF_INVALID');
});

test('POST with a matching token and allowed Origin gets past CSRF', async () => {
  const { token, cookie } = await getCsrf();
  const res = await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Origin: GOOD_ORIGIN,
      'Content-Type': 'application/json',
      'X-CSRF-Token': token,
      Cookie: `rm_csrf=${cookie}`,
    },
    body: '{}',
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test('state-changing requests are CSRF-protected on every router, not just auth', async () => {
  const targets = [
    ['POST', '/api/vehicles'],
    ['PATCH', '/api/admin/users/64b000000000000000000000/status'],
    ['POST', '/api/auctions/64b000000000000000000000/bids'],
    ['DELETE', '/api/vehicles/64b000000000000000000000'],
    ['POST', '/api/vehicles/64b000000000000000000000/images'],
  ];
  for (const [method, path] of targets) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json' },
      body: method === 'DELETE' ? undefined : '{}',
    });
    assert.equal(res.status, 403, `${method} ${path}`);
    assert.equal((await res.json()).code, 'CSRF_INVALID', `${method} ${path}`);
  }
});

test('protected routes answer 401 without a session (after CSRF passes)', async () => {
  const { token, cookie } = await getCsrf();
  const res = await fetch(`${base}/api/vehicles`, {
    method: 'POST',
    headers: {
      Origin: GOOD_ORIGIN,
      'Content-Type': 'application/json',
      'X-CSRF-Token': token,
      Cookie: `rm_csrf=${cookie}`,
    },
    body: '{}',
  });
  assert.equal(res.status, 401);
});

test('malformed JSON gets a clean 400 with no internals', async () => {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json' },
    body: '{"email": ',
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, 'Malformed request body');
  assert.equal(body.stack, undefined);
});

test('oversized JSON bodies are refused', async () => {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: GOOD_ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'x'.repeat(200_000) }),
  });
  assert.equal(res.status, 413);
});

test('unknown routes return JSON 404', async () => {
  const res = await fetch(`${base}/api/does-not-exist`);
  assert.equal(res.status, 404);
  assert.ok((await res.json()).error);
});

/** Send a request path exactly as written (fetch would tidy up ".." for us). */
function rawGet(path) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.address().port, path, method: 'GET' },
      (res) => {
        let text = '';
        res.on('data', (d) => { text += d; });
        res.on('end', () => resolve({ status: res.statusCode, text }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

test('static uploads cannot be used to read other files', async () => {
  const paths = [
    '/uploads/../src/app.js',
    '/uploads/%2e%2e/src/app.js',
    '/uploads/..%2fsrc%2fapp.js',
    '/uploads/vehicles/../../src/app.js',
    '/uploads/%2e%2e%2f%2e%2e%2f.env',
    '/uploads/',
  ];
  for (const p of paths) {
    const { status, text } = await rawGet(p);
    assert.ok(status >= 400, `${p} -> ${status}`);
    assert.ok(!text.includes('Rotavo Motors API entry point'), `${p} leaked source`);
  }
});

// =============================================================
// END OF FILE: backend/tests/appSecurity.test.js
// =============================================================
