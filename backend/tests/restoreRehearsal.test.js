// =============================================================
// FILE: backend/tests/restoreRehearsal.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for services/restoreRehearsal.js using a fake in-memory database:
//   the scratch name is always different from the live one, a restore
//   returns matching counts, a non-empty scratch database is refused, and a
//   write that loses documents is reported as a mismatch.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const fmt = require('../src/services/backupFormat');
const r = require('../src/services/restoreRehearsal');

function fakeDb({ preload = {}, dropEvery = 0 } = {}) {
  const store = {};
  for (const [k, n] of Object.entries(preload)) store[k] = Array.from({ length: n }, (_, i) => ({ i }));
  return {
    store,
    collection(name) {
      store[name] = store[name] || [];
      return {
        estimatedDocumentCount: async () => store[name].length,
        countDocuments: async () => store[name].length,
        insertMany: async (docs) => {
          // dropEvery > 0 simulates a server that silently loses documents.
          store[name].push(...docs.filter((_, i) => !(dropEvery && i % dropEvery === 0)));
        },
      };
    },
  };
}

const HEADER = fmt.encodeHeader(['users', 'vehicles'], new Date('2026-12-12T06:00:00Z'));
const lines = (n) => [HEADER, fmt.encodeLine('users', { a: 1 }), ...Array.from({ length: n }, (_, i) => fmt.encodeLine('vehicles', { n: i }))];

test('the scratch name is derived from the live name and always differs', () => {
  assert.equal(r.rehearsalDbName('rotavo'), 'rotavo_restore_rehearsal');
  assert.equal(r.rehearsalDbName('we$ird name!'), 'weirdname_restore_rehearsal');
  assert.equal(r.rehearsalDbName(''), 'rotavo_restore_rehearsal');
  assert.doesNotThrow(() => r.assertSafeTarget('rotavo', r.rehearsalDbName('rotavo')));
});

test('a target that is not a rehearsal database is refused', () => {
  assert.throws(() => r.assertSafeTarget('rotavo', 'rotavo'), /must end in/);
  assert.throws(() => r.assertSafeTarget('rotavo', 'production'), /must end in/);
  assert.throws(() => r.assertSafeTarget('rotavo', ''), /must end in/);
  assert.throws(() => r.assertSafeTarget('x_restore_rehearsal', 'x_restore_rehearsal'), /must not be the live/);
});

test('a restore returns matching counts', async () => {
  const db = fakeDb();
  const out = await r.restoreInto(db, lines(1200)); // more than one batch
  assert.deepEqual(out, { users: { expected: 1, actual: 1, ok: true }, vehicles: { expected: 1200, actual: 1200, ok: true } });
  assert.deepEqual(r.summarise(out), { ok: true, collections: 2, bad: [] });
});

test('a scratch database that already has documents is refused', async () => {
  await assert.rejects(r.restoreInto(fakeDb({ preload: { users: 3 } }), lines(2)), /already has 3 documents in "users"/);
});

test('lost documents are reported as a mismatch', async () => {
  const out = await r.restoreInto(fakeDb({ dropEvery: 2 }), lines(10));
  assert.equal(out.vehicles.ok, false);
  const s = r.summarise(out);
  assert.equal(s.ok, false);
  assert.ok(s.bad.includes('vehicles'));
});

test('empty input, a foreign file and an unlisted collection are refused', async () => {
  await assert.rejects(r.restoreInto(fakeDb(), []), /empty/);
  await assert.rejects(r.restoreInto(fakeDb(), ['{"x":1}']), /not a Rotavo Motors backup/);
  const bad = [fmt.encodeHeader(['users']), fmt.encodeLine('vehicles', { n: 1 })];
  await assert.rejects(r.restoreInto(fakeDb(), bad), /does not list/);
});

// =============================================================
// END OF FILE: backend/tests/restoreRehearsal.test.js
// PROJECT: Rotavo Motors
// =============================================================