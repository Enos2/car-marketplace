// =============================================================
// FILE: backend/tests/queryInjection.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards against database-operator injection (for example
//   ?make[$ne]=x or a JSON body with {"$gt": ""}).
//   - The web app must NOT use the "extended" query parser: with it,
//     "status[$ne]=x" would arrive as a nested object and many
//     controllers pass query values straight into a database filter.
//   - Even if one did arrive, the public listing filter only ever
//     builds plain strings, numbers and escaped patterns.
//   - The body sanitiser drops "$" and "." keys at every depth.
//   Uses the real app object but never starts a server or a database.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const app = require('../src/app');
const { sanitize } = require('../src/middleware/validate');
const { buildPublicFilter } = require('../src/controllers/vehicleController')._internal;

const containsOperatorKey = (value) => {
  if (Array.isArray(value)) return value.some(containsOperatorKey);
  if (value && typeof value === 'object' && !(value instanceof RegExp) && !(value instanceof Date)) {
    return Object.entries(value).some(([k, v]) => /^\$/.test(k) || k.includes('.') || containsOperatorKey(v));
  }
  return false;
};

test('query strings are parsed flat: no nested objects from "a[$ne]=b"', () => {
  const parse = app.get('query parser fn');
  assert.equal(typeof parse, 'function', 'the app must set a query parser');
  const q = parse('status[$ne]=x&make[$regex]=.*&a[b][c]=1&ok=1');
  for (const [key, value] of Object.entries(q)) {
    assert.notEqual(typeof value === 'object' && !Array.isArray(value), true, `${key} became a nested object`);
  }
  assert.equal(q.ok, '1');
});

test('public listing filter: hostile query values never become operators', () => {
  const hostile = {
    make: { $ne: 'x' },
    model: ['a', { $gt: '' }],
    bodyType: { $in: ['suv'] },
    fuelType: ['petrol', 'diesel'],
    county: { $regex: '.*' },
    minPrice: { $gt: 1 },
    maxYear: ['2020', '1'],
    priceDrop: { $ne: 'true' },
    featured: ['true'],
  };
  const filter = buildPublicFilter(hostile);
  // Allowed shapes: plain strings, booleans, patterns, and number ranges built by us ($gte / $lte).
  for (const [key, value] of Object.entries(filter)) {
    const plain = typeof value === 'string' || typeof value === 'boolean' || value instanceof RegExp;
    const range = value && typeof value === 'object' && !(value instanceof RegExp)
      && Object.entries(value).every(([op, n]) => (op === '$gte' || op === '$lte') && (typeof n === 'number' || n instanceof Date));
    assert.ok(plain || range, `${key} has an unexpected shape: ${JSON.stringify(value)}`);
  }
  assert.equal(filter.status, 'published');
  assert.equal(filter.bodyType, undefined);
  assert.equal(filter['location.county'], undefined);
  assert.equal(filter.price, undefined);
  assert.equal(filter.priceAmount, undefined);
  assert.equal(filter.priceDroppedAt, undefined);
});

test('regex-looking text in make is matched literally, not as a pattern', () => {
  const filter = buildPublicFilter({ make: '.*' });
  assert.ok(filter.make instanceof RegExp);
  assert.equal(filter.make.test('Toyota'), false);
  assert.equal(filter.make.test('.*'), true);
});

test('body sanitiser: "$" and "." keys are dropped at every depth', () => {
  const clean = sanitize({
    email: 'a@example.com',
    password: { $gt: '' },
    nested: { deep: { $where: 'sleep(1000)', fine: 1 }, 'a.b': 2 },
    list: [{ $ne: 1, ok: 2 }],
  });
  assert.equal(containsOperatorKey(clean), false);
  assert.equal(clean.email, 'a@example.com');
  assert.equal(clean.nested.deep.fine, 1);
  assert.equal(clean.list[0].ok, 2);
  assert.deepEqual(clean.password, {});
});

// =============================================================
// END OF FILE: backend/tests/queryInjection.test.js
// PROJECT: Rotavo Motors
// =============================================================