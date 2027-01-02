// =============================================================
// FILE: backend/tests/adminAuditList.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The audit log page list: it takes the same filter as the CSV download
//   (action prefix and a day range), is paged, refuses a bad date with a 400
//   instead of ignoring it, and still shows only the actor's name and email
//   (never the request address or browser). Database answers are faked.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const AuditLog = require('../src/models/AuditLog');
const { listAuditLogs } = require('../src/controllers/adminController');

function run(query, rows = []) {
  const seen = { filter: null, populate: null, skip: null, limit: null };
  const orig = { find: AuditLog.find, count: AuditLog.countDocuments };
  AuditLog.find = (filter) => {
    seen.filter = filter;
    const chain = {
      sort() { return chain; },
      skip(n) { seen.skip = n; return chain; },
      limit(n) { seen.limit = n; return chain; },
      populate(field, select) { seen.populate = [field, select]; return chain; },
      lean: async () => rows,
    };
    return chain;
  };
  AuditLog.countDocuments = async () => rows.length;
  return new Promise((resolve, reject) => {
    const res = { json: (body) => resolve({ body, seen }) };
    Promise.resolve(listAuditLogs({ query }, res, reject)).catch(reject).finally(() => {
      AuditLog.find = orig.find; AuditLog.countDocuments = orig.count;
    });
  });
}

test('the action is matched as a prefix, escaped', async () => {
  const { seen } = await run({ action: 'user.login' });
  assert.ok(seen.filter.action instanceof RegExp);
  assert.equal(seen.filter.action.test('user.login.failed'), true);
  assert.equal(seen.filter.action.test('xuser.login'), false);
  assert.equal(seen.filter.action.test('userXlogin'), false);
});

test('several actions, or one exact action, can be asked for', async () => {
  const many = (await run({ action: 'verification.viewed, user.activity.viewed' })).seen.filter.action;
  assert.equal(many.test('verification.viewed'), true);
  assert.equal(many.test('user.activity.viewed'), true);
  assert.equal(many.test('user.suspend'), false);
  const exact = (await run({ action: '=auth.password.reset' })).seen.filter.action;
  assert.equal(exact.test('auth.password.reset'), true);
  assert.equal(exact.test('auth.password.reset.requested'), false);
  const mixed = (await run({ action: '=auth.login.failed,vehicle' })).seen.filter.action;
  assert.equal(mixed.test('vehicle.remove'), true);
  assert.equal(mixed.test('auth.login.failed.x'), false);
});

test('empty terms are dropped, terms are escaped and at most 6 are used', async () => {
  assert.equal((await run({ action: ' , =, ,' })).seen.filter.action, undefined);
  const dots = (await run({ action: 'a.b,c*' })).seen.filter.action;
  assert.equal(dots.test('aXb'), false);
  assert.equal(dots.test('c*d'), true);
  const seven = (await run({ action: 'a1,a2,a3,a4,a5,a6,a7' })).seen.filter.action;
  assert.equal(seven.test('a6'), true);
  assert.equal(seven.test('a7'), false);
  await run({ action: '(,[,\\' });
});

test('a day range becomes whole UTC days, and no range leaves the date alone', async () => {
  const { seen } = await run({ from: '2027-01-01', to: '2027-01-02' });
  assert.equal(seen.filter.createdAt.$gte.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(seen.filter.createdAt.$lt.toISOString(), '2027-01-03T00:00:00.000Z');
  assert.equal((await run({})).seen.filter.createdAt, undefined);
});

test('a bad or backwards date is refused, not ignored', async () => {
  for (const q of [{ from: '2027-13-01' }, { to: 'yesterday' }, { from: '2027-01-05', to: '2027-01-01' }]) {
    await assert.rejects(() => run(q), (err) => err && err.status === 400);
  }
});

test('the list is paged and shows only the actor name and email', async () => {
  const { body, seen } = await run({ page: '3', limit: '100' }, [{ _id: 'x', action: 'a' }]);
  assert.equal(seen.skip, 200);
  assert.equal(seen.limit, 100);
  assert.deepEqual(seen.populate, ['actor', 'name email role']);
  assert.equal(body.pagination.page, 3);
});

// =============================================================
// END OF FILE: backend/tests/adminAuditList.test.js
// PROJECT: Rotavo Motors
// =============================================================