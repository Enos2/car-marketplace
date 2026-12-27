// =============================================================
// FILE: backend/tests/auctionsOverdueWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview warns when a live auction is still open more
//   than 10 minutes after its end time. That means the minute-by-minute auction
//   job has probably stopped, so bidding stays open and winners wait. A number
//   only. Without the Auction model nothing changes.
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

test('overdue auctions: none is silent, any is a warning', () => {
  assert.deepEqual(buildWarnings({ ...base, auctionsOverdue: 0 }), []);
  const one = buildWarnings({ ...base, auctionsOverdue: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['auctions_overdue', 'warn']]);
  assert.match(one[0].message, /^1 live auction has passed its end time by more than 10 minutes and was not closed\./);
  assert.match(buildWarnings({ ...base, auctionsOverdue: 3 })[0].message, /^3 live auctions have passed their end time/);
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

test('the overview counts live auctions that ended over 10 minutes ago', () => withStubs(async () => {
  const asked = [];
  const Auction = { countDocuments: async (f) => { asked.push(f); return f.status === 'live' ? 2 : 0; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Auction });
  assert.equal(out.auctionsOverdue, 2);
  assert.ok(out.warnings.some((w) => w.code === 'auctions_overdue'));
  const q = asked.find((f) => f.status === 'live');
  assert.equal(q.endsAt.$lte.getTime(), new Date('2026-12-25T09:50:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"seller"|"title"|amount|reserve/i);
}));

test('without the Auction model the number is zero and no warning appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.auctionsOverdue, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'auctions_overdue'));
}));

// =============================================================
// END OF FILE: backend/tests/auctionsOverdueWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================