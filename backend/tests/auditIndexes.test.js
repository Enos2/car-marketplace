// =============================================================
// FILE: backend/tests/auditIndexes.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The audit log only grows (it is append-only), so the queries the app
//   runs on it need an index that matches them, or they slow down as it
//   fills. Checks the schema declares the index used by the "Recent
//   activity" list (one person's newest events) and that the audit log
//   still refuses changes.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const AuditLog = require('../src/models/AuditLog');

function hasIndex(spec) {
  return AuditLog.schema.indexes().some(([fields]) => JSON.stringify(fields) === JSON.stringify(spec));
}

test('the "Recent activity" query has a matching index (person, newest first)', () => {
  assert.ok(hasIndex({ actor: 1, createdAt: -1 }));
});

test('the audit log still refuses updates and deletes (they fail before reaching any database)', async () => {
  const attempts = {
    updateOne: () => AuditLog.updateOne({}, { $set: { action: 'x' } }).exec(),
    updateMany: () => AuditLog.updateMany({}, { $set: { action: 'x' } }).exec(),
    deleteOne: () => AuditLog.deleteOne({}).exec(),
    deleteMany: () => AuditLog.deleteMany({}).exec(),
    findOneAndUpdate: () => AuditLog.findOneAndUpdate({}, { $set: { action: 'x' } }).exec(),
    findOneAndDelete: () => AuditLog.findOneAndDelete({}).exec(),
  };
  for (const [name, run] of Object.entries(attempts)) {
    await assert.rejects(run, /append-only/, `${name} was not refused`);
  }
});

// =============================================================
// END OF FILE: backend/tests/auditIndexes.test.js
// PROJECT: Rotavo Motors
// =============================================================