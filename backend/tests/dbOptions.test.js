// =============================================================
// FILE: backend/tests/dbOptions.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the database connection limits: every limit is set, the
//   values are sensible, and connectDB really passes them to mongoose
//   (checked with a fake connect, no real database is used).
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const { connectDB, CONNECTION_OPTIONS } = require('../src/config/db');

test('every connection limit is set and sensible', () => {
  const o = CONNECTION_OPTIONS;
  assert.ok(Object.isFrozen(o));
  assert.ok(o.serverSelectionTimeoutMS > 0 && o.serverSelectionTimeoutMS <= 30000);
  assert.ok(o.connectTimeoutMS > 0 && o.connectTimeoutMS <= 30000);
  assert.ok(o.socketTimeoutMS >= 30000 && o.socketTimeoutMS <= 120000, 'long enough for slow queries, not forever');
  assert.ok(o.maxPoolSize >= 5 && o.maxPoolSize <= 50);
  assert.ok(o.maxIdleTimeMS > 0);
});

test('connectDB passes the limits to mongoose and no secret is printed', async () => {
  const realConnect = mongoose.connect;
  const realLog = console.log;
  let seenUri;
  let seenOptions;
  const lines = [];
  mongoose.connect = async (uri, options) => { seenUri = uri; seenOptions = options; return mongoose; };
  console.log = (...a) => lines.push(a.join(' '));
  try {
    await connectDB();
  } finally {
    mongoose.connect = realConnect;
    console.log = realLog;
  }
  assert.equal(seenUri, process.env.MONGODB_URI);
  assert.deepEqual(seenOptions, { ...CONNECTION_OPTIONS });
  assert.ok(!lines.join('\n').includes(process.env.MONGODB_URI), 'the connection string must not be logged');
});

// =============================================================
// END OF FILE: backend/tests/dbOptions.test.js
// PROJECT: Rotavo Motors
// =============================================================