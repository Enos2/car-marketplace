// =============================================================
// FILE: backend/tests/listingsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview tells administrators when listings have been
//   waiting for approval for more than 24 hours (a note, and a warning from 10
//   listings). Numbers only: no seller or car details. Without the Vehicle model
//   nothing changes.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildWarnings, THRESHOLDS } = require('../src/services/securityOverview');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { _internal } = require('../src/controllers/adminSecurityController');

const base = { failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [] };

test('one waiting listing is a note, ten is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.listingsWaitingWarn, 10);
  assert.deepEqual(buildWarnings({ ...base, listingsWaiting: 0 }), []);
  const one = buildWarnings({ ...base, listingsWaiting: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['listings_waiting', 'info']]);
  assert.match(one[0].message, /^1 listing has been waiting for approval for more than 24 hours/);
  const ten = buildWarnings({ ...base, listingsWaiting: 10 });
  assert.equal(ten[0].level, 'warn');
  assert.match(ten[0].message, /^10 listings have been waiting/);
  assert.deepEqual(buildWarnings(base), []);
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

test('the overview counts pending listings last touched more than 24 hours ago', () => withStubs(async () => {
  const asked = [];
  const Vehicle = { countDocuments: async (f) => { asked.push(f); return 4; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Vehicle });
  assert.equal(out.listingsWaiting, 4);
  assert.ok(out.warnings.some((w) => w.code === 'listings_waiting'));
  assert.equal(asked[0].status, 'pending');
  assert.equal(asked[0].updatedAt.$lte.getTime(), new Date('2026-12-24T10:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"seller"|"make"|"vin"/i);
}));

test('without the Vehicle model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.listingsWaiting, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'listings_waiting'));
}));

test('the route handler passes the Vehicle model', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/adminSecurityController.js'), 'utf8');
  assert.match(c, /gather\(new Date\(\), \{ Report, Vehicle(, Viewing)?(, Payment)?(, SellerProfile)? \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/listingsWaitingWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================