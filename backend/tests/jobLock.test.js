// =============================================================
// FILE: backend/tests/jobLock.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the one-instance-at-a-time job lock, using a small
//   in-memory model that behaves like the real database for this
//   pattern (atomic upsert that fails with a duplicate-key error when
//   the job is currently locked).
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { acquire, release, withLock } = require('../src/services/jobLockService');

function fakeModel() {
  const docs = new Map(); // name -> { lockedUntil: Date, owner }
  return {
    docs,
    async findOneAndUpdate(filter, update) {
      const existing = docs.get(filter.name);
      const free = existing && existing.lockedUntil.getTime() <= filter.lockedUntil.$lte.getTime();
      if (existing && free) {
        Object.assign(existing, update.$set);
        return existing;
      }
      if (existing) {
        const err = new Error('E11000 duplicate key');
        err.code = 11000;
        throw err;
      }
      docs.set(filter.name, { name: filter.name, ...update.$set });
      return docs.get(filter.name);
    },
    async updateOne(filter, update) {
      const d = docs.get(filter.name);
      if (d && d.owner === filter.owner) Object.assign(d, update.$set);
    },
  };
}

test('acquire: the first caller gets the lock, the second does not', async () => {
  const model = fakeModel();
  assert.equal(await acquire('job', 1000, { model, now: 10_000, owner: 'A' }), true);
  assert.equal(await acquire('job', 1000, { model, now: 10_500, owner: 'B' }), false);
});

test('acquire: an expired lock can be taken over (crashed instance)', async () => {
  const model = fakeModel();
  assert.equal(await acquire('job', 1000, { model, now: 10_000, owner: 'A' }), true);
  assert.equal(await acquire('job', 1000, { model, now: 11_001, owner: 'B' }), true);
  assert.equal(model.docs.get('job').owner, 'B');
});

test('acquire: different jobs do not block each other', async () => {
  const model = fakeModel();
  assert.equal(await acquire('a', 1000, { model, now: 1, owner: 'A' }), true);
  assert.equal(await acquire('b', 1000, { model, now: 1, owner: 'A' }), true);
});

test('acquire: other database errors are not swallowed', async () => {
  const model = { async findOneAndUpdate() { throw new Error('connection lost'); } };
  await assert.rejects(() => acquire('job', 1000, { model }), /connection lost/);
});

test('release: only the owner can release early', async () => {
  const model = fakeModel();
  await acquire('job', 60_000, { model, now: 10_000, owner: 'A' });
  await release('job', { model, owner: 'B' });
  assert.equal(await acquire('job', 1000, { model, now: 10_100, owner: 'C' }), false, 'B must not free it');
  await release('job', { model, owner: 'A' });
  assert.equal(await acquire('job', 1000, { model, now: 10_200, owner: 'C' }), true);
});

test('withLock: runs the job once and frees the lock afterwards', async () => {
  const model = fakeModel();
  let runs = 0;
  const out = await withLock('job', 60_000, async () => { runs += 1; return 42; }, { model, now: 5_000, owner: 'A' });
  assert.deepEqual(out, { ran: true, result: 42 });
  const again = await withLock('job', 60_000, async () => { runs += 1; return 43; }, { model, now: 5_001, owner: 'B' });
  assert.deepEqual(again, { ran: true, result: 43 }, 'lock was released, so the next run may start');
  assert.equal(runs, 2);
});

test('withLock: a second instance skips while the first is still running', async () => {
  const model = fakeModel();
  let release1;
  const gate = new Promise((r) => { release1 = r; });
  const first = withLock('job', 60_000, () => gate, { model, now: 1_000, owner: 'A' });
  await new Promise((r) => setImmediate(r));
  const second = await withLock('job', 60_000, async () => 'never', { model, now: 1_010, owner: 'B' });
  assert.deepEqual(second, { ran: false });
  release1('done');
  assert.deepEqual(await first, { ran: true, result: 'done' });
});

test('withLock: the lock is freed even when the job throws, and the error reaches the caller', async () => {
  const model = fakeModel();
  await assert.rejects(() => withLock('job', 60_000, async () => { throw new Error('boom'); }, { model, now: 1, owner: 'A' }), /boom/);
  assert.equal(await acquire('job', 1000, { model, now: 2, owner: 'B' }), true);
});

// =============================================================
// END OF FILE: backend/tests/jobLock.test.js
// PROJECT: Rotavo Motors
// =============================================================
