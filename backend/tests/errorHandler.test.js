// =============================================================
// FILE: backend/tests/errorHandler.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards what an error response may say.
//   - Production: an unexpected 5xx is "Server error" only. No internal
//     message, no system/driver error code, no details, no stack.
//   - Our own ApiError messages and codes still reach the client.
//   - Mongo duplicate-key errors never echo the conflicting values.
//   - Development still shows the stack for debugging.
//   Uses a fake response object; no network and no database.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const ApiError = require('../src/utils/ApiError');

const ENV_PATH = require.resolve('../src/config/env');
const HANDLER_PATH = require.resolve('../src/middleware/errorHandler');

// env is frozen, so load a fresh copy of the handler with a copy of env
// that says "production" or "development".
function loadHandler(over) {
  const realEnv = require(ENV_PATH);
  const savedEnvEntry = require.cache[ENV_PATH];
  delete require.cache[HANDLER_PATH];
  require.cache[ENV_PATH] = { ...savedEnvEntry, exports: { ...realEnv, ...over } };
  try {
    return require(HANDLER_PATH);
  } finally {
    require.cache[ENV_PATH] = savedEnvEntry;
    delete require.cache[HANDLER_PATH];
  }
}

function run(err, { prod = false, dev = false } = {}) {
  const errorHandler = loadHandler({ isProd: prod, isDev: dev });
  const out = { status: null, body: null };
  const res = {
    status(s) { out.status = s; return this; },
    json(b) { out.body = b; return this; },
  };
  errorHandler(err, { id: 'req-1', method: 'GET', originalUrl: '/api/x?token=abc' }, res, () => {});
  return out;
}

test('production: unexpected 5xx hides the message, system code and details', () => {
  const err = new Error('connect ECONNREFUSED 10.0.0.5:27017');
  err.code = 'ECONNREFUSED';
  err.details = { host: '10.0.0.5', user: 'dbadmin' };
  err.stack = 'STACKTEXT';
  const { status, body } = run(err, { prod: true });
  assert.equal(status, 500);
  assert.equal(body.error, 'Server error');
  assert.equal('code' in body, false);
  assert.equal('details' in body, false);
  assert.equal('stack' in body, false);
  const text = JSON.stringify(body);
  for (const secret of ['10.0.0.5', 'ECONNREFUSED', 'dbadmin', 'STACKTEXT']) {
    assert.equal(text.includes(secret), false, `${secret} must not leak`);
  }
  assert.equal(body.requestId, 'req-1');
});

test('production: our own ApiError keeps its message and code', () => {
  const err = ApiError.conflict('This listing can no longer be renewed').withCode('NOT_RENEWABLE');
  const { status, body } = run(err, { prod: true });
  assert.equal(status, 409);
  assert.equal(body.error, 'This listing can no longer be renewed');
  assert.equal(body.code, 'NOT_RENEWABLE');
});

test('duplicate key: says what is taken, never the value', () => {
  const err = new Error('E11000 duplicate key { email: "secret@example.com" }');
  err.code = 11000;
  err.keyPattern = { email: 1 };
  err.keyValue = { email: 'secret@example.com' };
  const { status, body } = run(err, { prod: true });
  assert.equal(status, 409);
  assert.equal(JSON.stringify(body).includes('secret@example.com'), false);
});

test('Mongoose cast error: generic message, no internal path', () => {
  const err = new Error('Cast to ObjectId failed for value "x" at path "_id" for model "Vehicle"');
  err.name = 'CastError';
  const { status, body } = run(err, { prod: true });
  assert.equal(status, 400);
  assert.equal(body.error, 'Invalid identifier or value');
  assert.equal(JSON.stringify(body).includes('Vehicle'), false);
});

test('development: a 5xx still carries the stack for debugging', () => {
  const err = new Error('boom');
  err.stack = 'STACKTEXT';
  const { body } = run(err, { dev: true });
  assert.equal(body.stack, 'STACKTEXT');
});

// =============================================================
// END OF FILE: backend/tests/errorHandler.test.js
// PROJECT: Rotavo Motors
// =============================================================