// =============================================================
// FILE: backend/tests/expiryJobsOverdueWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview warns when the offer expiry job or the
//   listing expiry job seems to have stopped: open offers (pending or
//   countered) more than 45 minutes past their expiry (the job runs every
//   15 minutes) and published listings more than 3 hours past their expiry
//   (the job runs hourly). Numbers only. Without the Offer or Vehicle model
//   nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildWarnings } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('overdue offers and listings: none is silent, any is a warning', () => {
  assert.deepEqual(buildWarnings({ ...base, offersOverdue: 0, listingsOverdue: 0 }), []);
  const o = buildWarnings({ ...base, offersOverdue: 1 });
  assert.deepEqual(o.map((w) => [w.code, w.level]), [['offers_overdue', 'warn']]);
  assert.match(o[0].message, /^1 open offer is more than 45 minutes past its expiry time/);
  assert.match(buildWarnings({ ...base, offersOverdue: 4 })[0].message, /^4 open offers are more than 45 minutes/);
  const l = buildWarnings({ ...base, listingsOverdue: 2 });
  assert.deepEqual(l.map((w) => [w.code, w.level]), [['listings_overdue', 'warn']]);
  assert.match(l[0].message, /^2 published listings are more than 3 hours past their expiry time/);
  assert.match(buildWarnings({ ...base, listingsOverdue: 1 })[0].message, /^1 published listing is more than 3 hours past its expiry/);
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

test('the overview counts overdue offers and listings with the right cut-off times', () => withStubs(async () => {
  const oAsked = [];
  const vAsked = [];
  const Offer = { countDocuments: async (f) => { oAsked.push(f); return 3; } };
  const Vehicle = { countDocuments: async (f) => { vAsked.push(f); return f.status === 'published' ? 2 : 0; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Offer, Vehicle });
  assert.equal(out.offersOverdue, 3);
  assert.equal(out.listingsOverdue, 2);
  assert.ok(out.warnings.some((w) => w.code === 'offers_overdue'));
  assert.ok(out.warnings.some((w) => w.code === 'listings_overdue'));
  assert.equal(oAsked[0].open, true);
  assert.equal(oAsked[0].expiresAt.$lte.getTime(), new Date('2026-12-25T09:15:00Z').getTime());
  const v = vAsked.find((f) => f.status === 'published');
  assert.equal(v.expiresAt.$lte.getTime(), new Date('2026-12-25T07:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"seller"|"buyer"|"title"|amount/i);
}));

test('without the models the numbers are zero and no warnings appear', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.offersOverdue, 0);
  assert.equal(out.listingsOverdue, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'offers_overdue' || w.code === 'listings_overdue'));
}));

// =============================================================
// END OF FILE: backend/tests/expiryJobsOverdueWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================