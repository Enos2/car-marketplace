// =============================================================
// FILE: backend/tests/auctionsUnsettledWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview tells administrators when auctions ended with
//   a winner more than 7 days ago and nobody settled them (a note, and a
//   warning from 5 auctions). Numbers only: no seller, winner, car or amount.
//   Without the Auction model nothing changes.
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

test('one unsettled auction is a note, five is a warning, none is silent', () => {
  assert.equal(THRESHOLDS.auctionsUnsettledWarn, 5);
  assert.deepEqual(buildWarnings({ ...base, auctionsUnsettled: 0 }), []);
  const one = buildWarnings({ ...base, auctionsUnsettled: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['auctions_unsettled', 'info']]);
  assert.match(one[0].message, /^1 auction ended with a winner more than 7 days ago and is not settled yet/);
  const five = buildWarnings({ ...base, auctionsUnsettled: 5 });
  assert.equal(five[0].level, 'warn');
  assert.match(five[0].message, /^5 auctions ended with a winner more than 7 days ago and are not settled yet/);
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

test('the overview counts ended auctions with a winner older than 7 days', () => withStubs(async () => {
  const asked = [];
  const Auction = { countDocuments: async (f) => { asked.push(f); return 2; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Auction });
  assert.equal(out.auctionsUnsettled, 2);
  assert.ok(out.warnings.some((w) => w.code === 'auctions_unsettled'));
  assert.equal(asked[0].status, 'ended');
  assert.deepEqual(asked[0].winner, { $ne: null });
  assert.equal(asked[0].endsAt.$lte.getTime(), new Date('2026-12-18T10:00:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"seller"|"winner"|"title"|amount/i);
}));

test('without the Auction model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.auctionsUnsettled, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'auctions_unsettled'));
}));

test('the route handler passes the Auction model', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/adminSecurityController.js'), 'utf8');
  assert.match(c, /gather\(new Date\(\), \{[^}]*\bAuction\b[^}]*\}\)/);
});

// =============================================================
// END OF FILE: backend/tests/auctionsUnsettledWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================