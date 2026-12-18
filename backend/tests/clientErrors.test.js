// =============================================================
// FILE: backend/tests/clientErrors.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the crashed-page report endpoint: it answers 204 with no
//   body, keeps only short clean fields, drops query strings and ids
//   from the page path, cannot forge log lines, redacts secrets, and
//   sits behind its own rate limiter. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { reportClientError, _internal } = require('../src/controllers/clientErrorController');
const limiters = require('../src/middleware/rateLimiters');

function run(body, agent = 'TestBrowser/1.0') {
  const lines = [];
  const original = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  const res = { code: null, ended: false, body: undefined };
  res.status = (c) => { res.code = c; return res; };
  res.end = (b) => { res.ended = true; res.body = b; return res; };
  res.json = (b) => { res.body = b; return res; };
  try {
    reportClientError({ body, get: () => agent }, res);
  } finally {
    console.error = original;
  }
  return { res, out: lines.join('\n') };
}

test('answers 204 with no body', () => {
  const { res } = run({ name: 'TypeError', message: 'x is not a function', path: '/cars' });
  assert.equal(res.code, 204);
  assert.equal(res.body, undefined);
});

test('logs the three fields and the browser name', () => {
  const { out } = run({ name: 'TypeError', message: 'boom', path: '/cars/new' });
  assert.match(out, /client error/);
  assert.match(out, /TypeError/);
  assert.match(out, /boom/);
  assert.match(out, /\/cars\/new/);
  assert.match(out, /TestBrowser/);
});

test('ignores extra fields and bad bodies without crashing', () => {
  const { res, out } = run({ name: 'E', message: 'm', path: '/', email: 'a@b.co', cookie: 'abc' });
  assert.equal(res.code, 204);
  assert.ok(!out.includes('a@b.co'));
  for (const bad of [undefined, null, 'text', 42, [], { name: { a: 1 }, message: 5, path: [] }]) {
    assert.equal(run(bad).res.code, 204);
  }
});

test('cuts long text and removes control characters (no forged log lines)', () => {
  assert.equal(_internal.clip('a'.repeat(500), 200).length, 200);
  assert.equal(_internal.clip('a\nFAKE LINE\r\u0000b', 50).includes('\n'), false);
  assert.equal(_internal.clip(123, 10), '');
  const { out } = run({ name: 'E', message: 'ok\n{"level":"error","msg":"forged"}', path: '/' });
  assert.equal(out.split('\n').length, 1, 'one report must be one log line');
});

test('the page path loses its query, hash and id-like parts', () => {
  assert.equal(_internal.safePath('/reset?token=SECRET123#x'), '/reset');
  assert.equal(_internal.safePath('/cars/64b7f0c2a1d3e4f5a6b7c8d9'), '/cars/:id');
  assert.equal(_internal.safePath('/a/' + 'z'.repeat(60)), '/a/:id');
  assert.ok(_internal.safePath('/' + 'p/'.repeat(200)).length <= 120);
  const { out } = run({ name: 'E', message: 'm', path: '/reset-password?token=SECRET123' });
  assert.ok(!out.includes('SECRET123'));
});

test('secrets typed into a message are redacted by the log writer', () => {
  const { out } = run({ name: 'E', message: 'failed at mongodb+srv://admin:hunter2@cluster/db and Bearer abc.def.ghi', path: '/' });
  assert.ok(!out.includes('hunter2'));
  assert.ok(!out.includes('abc.def.ghi'));
});

test('the route uses its own rate limiter', () => {
  assert.equal(typeof limiters.clientErrorLimiter, 'function');
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../src/routes/clientErrorRoutes.js'), 'utf8');
  assert.match(src, /router\.post\('\/', clientErrorLimiter, reportClientError\)/);
});

test('the controller touches no database and no email', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../src/controllers/clientErrorController.js'), 'utf8');
  assert.ok(!/require\('\.\.\/models/.test(src));
  assert.ok(!/emailService|mongoose/.test(src));
});

// =============================================================
// END OF FILE: backend/tests/clientErrors.test.js
// PROJECT: Rotavo Motors
// =============================================================