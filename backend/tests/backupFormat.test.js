// =============================================================
// FILE: backend/tests/backupFormat.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose: tests for the database backup file format.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const fmt = require('../src/services/backupFormat');

test('a record survives encode then decode exactly', () => {
  const doc = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Wanjiku',
    priceAmount: 1850000000,
    at: new Date('2026-12-06T10:00:00.000Z'),
    nested: { ref: new mongoose.Types.ObjectId(), list: [1, 2.5, 'x', null] },
  };
  const back = fmt.decodeLine(fmt.encodeLine('vehicles', doc));
  assert.equal(back.collection, 'vehicles');
  assert.equal(String(back.doc._id), String(doc._id));
  assert.ok(back.doc._id instanceof mongoose.Types.ObjectId);
  assert.equal(back.doc.at.getTime(), doc.at.getTime());
  assert.equal(back.doc.priceAmount, doc.priceAmount);
  assert.equal(String(back.doc.nested.ref), String(doc.nested.ref));
  assert.deepEqual(back.doc.nested.list, [1, 2.5, 'x', null]);
});

test('header: accepted, and foreign or damaged files are refused', () => {
  const h = fmt.parseHeader(fmt.encodeHeader(['users', 'vehicles'], new Date('2026-12-06T00:00:00Z')));
  assert.deepEqual(h.collections, ['users', 'vehicles']);
  assert.equal(h.version, 1);
  assert.throws(() => fmt.parseHeader('not json'), /not a Rotavo/);
  assert.throws(() => fmt.parseHeader('{"hello":1}'), /not a Rotavo/);
  assert.throws(() => fmt.parseHeader('{"rotavo":"backup","version":99,"collections":[]}'), /Unsupported/);
  assert.throws(() => fmt.parseHeader('{"rotavo":"backup","version":1,"collections":["../x"]}'), /invalid collection/);
});

test('collection names: unsafe ones are rejected', () => {
  for (const bad of ['', 'system.users', 'a b', '$cmd', '../x', 'x'.repeat(101), null, 5]) {
    assert.equal(fmt.isSafeName(bad), false, String(bad));
  }
  assert.equal(fmt.isSafeName('auditlogs'), true);
  assert.equal(fmt.isSafeName('refresh_tokens-v2.1'), true);
  assert.deepEqual(JSON.parse(fmt.encodeHeader(['users', 'system.x', '$bad'])).collections, ['users']);
  assert.throws(() => fmt.encodeLine('system.users', {}), /Invalid collection/);
});

test('decodeLine refuses damaged lines', () => {
  assert.throws(() => fmt.decodeLine('{oops'), /damaged/);
  assert.throws(() => fmt.decodeLine('{"c":"users"}'), /damaged/);
  assert.throws(() => fmt.decodeLine('{"c":"system.users","d":{}}'), /damaged/);
  assert.throws(() => fmt.decodeLine('{"c":"users","d":null}'), /damaged/);
});

// =============================================================
// END OF FILE: backend/tests/backupFormat.test.js
// PROJECT: Rotavo Motors
// =============================================================
