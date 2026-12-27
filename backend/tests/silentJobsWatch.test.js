// =============================================================
// FILE: backend/tests/silentJobsWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview names background jobs that have run before
//   but have gone quiet: the viewing sweep (more than 45 minutes, or three
//   intervals if longer) and the two weekly email jobs (more than 8 days).
//   Each job touches its lock row on every run, so the row's last-updated time
//   is the heartbeat. A job that never ran, or is switched off, is never named.
//   Names only. Without the JobLock model nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWarnings, silentJobs } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };
const now = new Date('2026-12-25T10:00:00Z');
const ago = (ms) => new Date(now.getTime() - ms);
const MIN = 60000;
const DAY = 86400000;

test('rule: a note naming the jobs, singular and plural, none is silent', () => {
  assert.deepEqual(buildWarnings({ ...base, silentJobs: [] }), []);
  const one = buildWarnings({ ...base, silentJobs: ['viewing-sweep'] });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['jobs_silent', 'info']]);
  assert.match(one[0].message, /^This background job has not run for much longer than its schedule: viewing-sweep\./);
  assert.match(buildWarnings({ ...base, silentJobs: ['a', 'b'] })[0].message, /^These background jobs have not run for much longer than their schedule: a, b\./);
});

test('silentJobs: only jobs that ran before, are switched on and are past the gap', () => {
  const locks = [
    { name: 'viewing-sweep', updatedAt: ago(46 * MIN) },
    { name: 'seller-digest', updatedAt: ago(9 * DAY) },
    { name: 'buyer-digest', updatedAt: ago(7 * DAY) },
    { name: 'offer-expiry', updatedAt: ago(100 * DAY) },
  ];
  assert.deepEqual(silentJobs(locks, now), ['viewing-sweep', 'seller-digest']);
  assert.deepEqual(silentJobs(locks, now, { viewingSweepEnabled: false, sellerDigestEnabled: false }), []);
  assert.deepEqual(silentJobs([], now), []);
  assert.deepEqual(silentJobs(undefined, now), []);
  assert.deepEqual(silentJobs([{ name: 'viewing-sweep', updatedAt: ago(44 * MIN) }], now), []);
});

test('silentJobs: a long interval allows three intervals before a note', () => {
  const lock = [{ name: 'viewing-sweep', updatedAt: ago(100 * MIN) }];
  assert.deepEqual(silentJobs(lock, now, { viewingSweepMinutes: 60 }), []);
  assert.deepEqual(silentJobs(lock, now, { viewingSweepMinutes: 15 }), ['viewing-sweep']);
});

function withStubs(fn) {
  const orig = {
    ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find,
    rd: RefreshToken.distinct, mc: Message.countDocuments,
  };
  AuditLog.countDocuments = async () => 0;
  AuditLog.aggregate = async () => [];
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  return fn().finally(() => {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  });
}

test('the overview reads only the three job rows and names the quiet ones', () => withStubs(async () => {
  const asked = [];
  const JobLock = {
    find(f) {
      asked.push(f);
      return { select() { return this; }, lean: async () => [{ name: 'seller-digest', updatedAt: ago(10 * DAY) }, { name: 'viewing-sweep', updatedAt: ago(MIN) }] };
    },
  };
  const out = await _internal.gather(now, { JobLock });
  assert.deepEqual(out.silentJobs, ['seller-digest']);
  assert.ok(out.warnings.some((w) => w.code === 'jobs_silent' && /seller-digest/.test(w.message)));
  assert.deepEqual(asked[0].name.$in.sort(), ['buyer-digest', 'seller-digest', 'viewing-sweep']);
}));

test('without the JobLock model nothing is named', () => withStubs(async () => {
  const out = await _internal.gather(now);
  assert.deepEqual(out.silentJobs, []);
  assert.ok(!out.warnings.some((w) => w.code === 'jobs_silent'));
}));

// =============================================================
// END OF FILE: backend/tests/silentJobsWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================