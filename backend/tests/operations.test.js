// =============================================================
// FILE: backend/tests/operations.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the operations features:
//     - request IDs (safe reuse, replacement of unsafe values,
//       returned in header and in error bodies, exposed to CORS)
//     - liveness (/api/health) versus readiness (/api/ready)
//     - similar-listings scoring and route input checks
//   The HTTP tests run against the real app with no database.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { SAFE_ID, newRequestId, pickRequestId } = require('../src/middleware/requestContext');
const { _internal: vehicle } = require('../src/controllers/vehicleController');

const GOOD_ORIGIN = 'https://rotavo-motors.web.app';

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

// ---------- request id (pure) --------------------------------
test('newRequestId looks like req_ + 16 hex and is unique', () => {
  const a = newRequestId();
  const b = newRequestId();
  assert.match(a, /^req_[0-9a-f]{16}$/);
  assert.notEqual(a, b);
  assert.ok(SAFE_ID.test(a));
});

test('pickRequestId reuses safe values and replaces everything else', () => {
  assert.equal(pickRequestId('abc12345-XYZ_9.0'), 'abc12345-XYZ_9.0');
  assert.equal(pickRequestId(['abc12345', 'second']), 'abc12345'); // repeated header: first wins
  for (const bad of ['short', 'x'.repeat(65), 'has space in it', 'new\nline-injection', '<script>alert(1)</script>', '', undefined, null, 42, {}]) {
    const out = pickRequestId(bad);
    assert.notEqual(out, bad);
    assert.match(out, /^req_[0-9a-f]{16}$/);
  }
});

// ---------- request id (HTTP) --------------------------------
test('every response carries an X-Request-Id', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.match(res.headers.get('x-request-id'), /^req_[0-9a-f]{16}$/);
});

test('a safe incoming X-Request-Id is echoed back', async () => {
  const res = await fetch(`${base}/api/health`, { headers: { 'X-Request-Id': 'trace-abc-12345' } });
  assert.equal(res.headers.get('x-request-id'), 'trace-abc-12345');
});

test('an unsafe incoming X-Request-Id is replaced', async () => {
  const res = await fetch(`${base}/api/health`, { headers: { 'X-Request-Id': 'bad id!!' } });
  assert.match(res.headers.get('x-request-id'), /^req_[0-9a-f]{16}$/);
});

test('error responses include the same requestId as the header', async () => {
  const res = await fetch(`${base}/api/vehicles/compare?ids=nope`);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.requestId, res.headers.get('x-request-id'));
});

test('404 responses include a requestId too', async () => {
  const res = await fetch(`${base}/api/this-route-does-not-exist`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.requestId, res.headers.get('x-request-id'));
});

test('CORS exposes X-Request-Id so the web app can show it to the user', async () => {
  const res = await fetch(`${base}/api/health`, { headers: { Origin: GOOD_ORIGIN } });
  assert.match(res.headers.get('access-control-expose-headers'), /X-Request-Id/i);
});

// ---------- health vs readiness ------------------------------
test('liveness: /api/health is 200 even when the database is down', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.db, 'disconnected'); // no database in tests
  assert.equal(body.uptime, undefined);
});

test('readiness: /api/ready is 503 when the database is not connected', async () => {
  const res = await fetch(`${base}/api/ready`);
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { ok: false, db: 'disconnected' });
});

test('health checks are not rate limited and are not cached', async () => {
  const res = await fetch(`${base}/api/ready`);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('ratelimit-limit'), null);
});

// ---------- similar listings ---------------------------------
const base1 = {
  make: 'Toyota', model: 'Harrier', year: 2018, bodyType: 'suv', fuelType: 'petrol',
  priceAmount: 4_000_000, priceCurrency: 'KES', location: { county: 'Nairobi' },
};

test('similarityScore: an identical car in the same place scores highest', () => {
  assert.equal(vehicle.similarityScore(base1, { ...base1 }), 14); // 3+3+2+1+1+2+2
});

test('similarityScore: same make and model beats same body type only', () => {
  const sameModel = { ...base1, year: 2016, priceAmount: 4_300_000, location: { county: 'Mombasa' } };
  const sameBodyOnly = { ...base1, make: 'Subaru', model: 'Forester', year: 2016, priceAmount: 4_300_000, location: { county: 'Mombasa' } };
  assert.ok(vehicle.similarityScore(base1, sameModel) > vehicle.similarityScore(base1, sameBodyOnly));
});

test('similarityScore: matching is case-insensitive and ignores spaces', () => {
  const shouty = { ...base1, make: ' TOYOTA ', model: 'harrier' };
  assert.equal(vehicle.similarityScore(base1, shouty), vehicle.similarityScore(base1, { ...base1 }));
});

test('similarityScore: price only counts within the same currency', () => {
  const usd = { ...base1, priceCurrency: 'USD', priceAmount: 4_000_000 };
  assert.equal(vehicle.similarityScore(base1, usd), vehicle.similarityScore(base1, { ...base1 }) - 2);
});

test('similarityScore: year gap tiers and missing data never throw', () => {
  const gap = (y) => vehicle.similarityScore({ year: 2018 }, { year: y });
  assert.equal(gap(2020), 2);  // within 2 years
  assert.equal(gap(2013), 1);  // within 5 years
  assert.equal(gap(2000), 0);  // too far
  assert.doesNotThrow(() => vehicle.similarityScore({}, {}));
  assert.doesNotThrow(() => vehicle.similarityScore({ make: 5 }, { make: null }));
});

test('GET /api/vehicles/:id/similar rejects a bad id before any database work', async () => {
  const res = await fetch(`${base}/api/vehicles/not-an-id/similar`);
  assert.equal(res.status, 400);
});

// =============================================================
// END OF FILE: backend/tests/operations.test.js
// =============================================================
