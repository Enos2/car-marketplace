// =============================================================
// FILE: backend/tests/jobHeartbeat.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Every time a job takes its lock it also writes lastRunAt, the heartbeat
//   the admin overview reads to notice a job that went quiet. Rows written
//   before this existed (no lastRunAt) still work through their updatedAt.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { acquire } = require('../src/services/jobLockService');
const { silentJobs } = require('../src/services/securityOverview');

const now = new Date('2026-12-25T10:00:00Z');
const MIN = 60000;

test('acquire writes lastRunAt with the time it started', async () => {
  const seen = [];
  const model = { async findOneAndUpdate(filter, update) { seen.push(update.$set); return {}; } };
  assert.equal(await acquire('job', 1000, { model, now: now.getTime(), owner: 'A' }), true);
  assert.equal(seen[0].lastRunAt.getTime(), now.getTime());
  assert.equal(seen[0].lockedUntil.getTime(), now.getTime() + 1000);
});

test('the heartbeat prefers lastRunAt and falls back to updatedAt', () => {
  const old = new Date(now.getTime() - 200 * MIN);
  const fresh = new Date(now.getTime() - MIN);
  // lastRunAt is recent even though updatedAt is old: not silent
  assert.deepEqual(silentJobs([{ name: 'viewing-sweep', lastRunAt: fresh, updatedAt: old }], now), []);
  // lastRunAt is old: silent
  assert.deepEqual(silentJobs([{ name: 'viewing-sweep', lastRunAt: old, updatedAt: fresh }], now), ['viewing-sweep']);
  // an older row with no lastRunAt uses updatedAt
  assert.deepEqual(silentJobs([{ name: 'viewing-sweep', updatedAt: old }], now), ['viewing-sweep']);
  assert.deepEqual(silentJobs([{ name: 'viewing-sweep', updatedAt: fresh }], now), []);
});

test('the model has the field and the overview asks for it', () => {
  const root = path.join(__dirname, '..', 'src');
  assert.match(fs.readFileSync(path.join(root, 'models', 'JobLock.js'), 'utf8'), /lastRunAt:\s*\{\s*type:\s*Date/);
  assert.match(fs.readFileSync(path.join(root, 'controllers', 'adminSecurityController.js'), 'utf8'), /select\('name lastRunAt updatedAt'\)/);
});

// =============================================================
// END OF FILE: backend/tests/jobHeartbeat.test.js
// PROJECT: Rotavo Motors
// =============================================================