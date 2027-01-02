// =============================================================
// FILE: backend/tests/adminLockedUsers.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin user list: ?locked=1 only asks for accounts locked out now, each
//   row says "locked" true or false, and the lock time itself is never sent.
//   Database answers are faked; no real database is used.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/models/User');
const { listUsers } = require('../src/controllers/adminController');

function run(query, rows) {
  const seen = { filter: null, select: null };
  const orig = { find: User.find, count: User.countDocuments };
  User.find = (filter) => {
    seen.filter = filter;
    const chain = {
      select(s) { seen.select = s; return chain; },
      sort() { return chain; },
      skip() { return chain; },
      limit() { return chain; },
      lean: async () => rows,
    };
    return chain;
  };
  User.countDocuments = async () => rows.length;
  return new Promise((resolve, reject) => {
    const res = { json: (body) => resolve({ body, seen }) };
    Promise.resolve(listUsers({ query }, res, reject)).catch(reject).finally(() => {
      User.find = orig.find; User.countDocuments = orig.count;
    });
  });
}

test('without ?locked the list is not narrowed by lock time', async () => {
  const { seen } = await run({}, []);
  assert.equal(seen.filter.lockedUntil, undefined);
});

test('?locked=1 asks only for accounts locked right now', async () => {
  const before = Date.now();
  const { seen } = await run({ locked: '1' }, []);
  const gt = seen.filter.lockedUntil.$gt;
  assert.ok(gt instanceof Date && gt.getTime() >= before);
});

test('any other ?locked value is ignored', async () => {
  const { seen } = await run({ locked: 'yes' }, []);
  assert.equal(seen.filter.lockedUntil, undefined);
});

test('rows say locked true or false and never carry the lock time or counters', async () => {
  const future = new Date(Date.now() + 600000);
  const past = new Date(Date.now() - 600000);
  const { body, seen } = await run({}, [
    { _id: 'a', name: 'A', lockedUntil: future },
    { _id: 'b', name: 'B', lockedUntil: past },
    { _id: 'c', name: 'C' },
  ]);
  assert.deepEqual(body.data.map((u) => u.locked), [true, false, false]);
  for (const u of body.data) assert.equal('lockedUntil' in u, false);
  for (const hidden of ['tokenVersion', 'failedLoginAttempts', 'lastFailedAt']) assert.match(seen.select, new RegExp(`-${hidden}`));
  assert.doesNotMatch(seen.select, /-lockedUntil/);
});

// =============================================================
// END OF FILE: backend/tests/adminLockedUsers.test.js
// PROJECT: Rotavo Motors
// =============================================================