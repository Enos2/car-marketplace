// =============================================================
// FILE: backend/tests/backupVerify.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for services/backupVerify.js (no database): a good backup passes,
//   and every kind of damage is reported without leaking document contents.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const fmt = require('../src/services/backupFormat');
const { verifyLines, formatReport } = require('../src/services/backupVerify');

const NOW = new Date('2026-12-12T12:00:00Z');
const header = (cols, at = '2026-12-12T06:00:00Z') => fmt.encodeHeader(cols, new Date(at));
const rec = (c, d) => fmt.encodeLine(c, d);

test('a good backup is ok and counts each collection', async () => {
  const r = await verifyLines([header(['users', 'vehicles']), rec('users', { name: 'A' }), rec('vehicles', { make: 'Toyota' }), rec('vehicles', { make: 'Mazda' })], { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.records, 3);
  assert.deepEqual(r.perCollection, { users: 1, vehicles: 2 });
  assert.equal(r.ageDays, 0);
  assert.deepEqual(r.warnings, []);
});

test('works with an async iterable too', async () => {
  async function* gen() { yield header(['users', 'vehicles']); yield rec('users', { n: 1 }); yield rec('vehicles', { n: 1 }); }
  assert.equal((await verifyLines(gen(), { now: NOW })).ok, true);
});

test('a file that is not a Rotavo backup fails', async () => {
  const r = await verifyLines(['{"hello":"world"}'], { now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /not a Rotavo Motors backup/);
  assert.equal((await verifyLines(['plain text'], { now: NOW })).ok, false);
});

test('an empty file fails', async () => {
  const r = await verifyLines([], { now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /empty/);
});

test('a header with no records fails', async () => {
  const r = await verifyLines([header(['users'])], { now: NOW });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /no records/.test(p)));
});

test('damaged lines are counted and fail the check', async () => {
  const r = await verifyLines([header(['users', 'vehicles']), rec('users', { n: 1 }), '{not json', '', 'garbage'], { now: NOW });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /2 lines of the backup are damaged/.test(p)));
});

test('a record for a collection the header does not list fails', async () => {
  const r = await verifyLines([header(['users']), rec('users', { n: 1 }), rec('vehicles', { n: 1 })], { now: NOW });
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /does not list/.test(p)));
});

test('an old backup only warns', async () => {
  const r = await verifyLines([header(['users', 'vehicles'], '2026-12-01T00:00:00Z'), rec('users', { n: 1 }), rec('vehicles', { n: 1 })], { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.ageDays, 11);
  assert.ok(r.warnings.some((w) => /11 days old/.test(w)));
});

test('a missing expected collection only warns', async () => {
  const r = await verifyLines([header(['users', 'vehicles']), rec('users', { n: 1 })], { now: NOW });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => /"vehicles"/.test(w)));
});

test('the report shows counts and never document contents', async () => {
  const r = await verifyLines([header(['users', 'vehicles']), rec('users', { email: 'secret@example.com', passwordHash: 'HASH123' }), rec('vehicles', { n: 1 })], { now: NOW });
  const text = formatReport(r, { file: 'x.ndjson.gz', sizeBytes: 2048, looseMode: true });
  assert.ok(!/secret@example\.com|HASH123/.test(text));
  assert.match(text, /users: 1/);
  assert.match(text, /can be restored/);
  assert.match(text, /chmod 600/);
  assert.match(formatReport({ ...r, ok: false, problems: ['x'] }), /CANNOT be restored/);
});

// =============================================================
// END OF FILE: backend/tests/backupVerify.test.js
// PROJECT: Rotavo Motors
// =============================================================