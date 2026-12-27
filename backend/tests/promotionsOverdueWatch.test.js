// =============================================================
// FILE: backend/tests/promotionsOverdueWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin security overview notes when the promotion job seems to have
//   stopped: a listing whose promotion ended over 45 minutes ago still has its
//   promotion dates (the job runs every 15 minutes). Search already ignores
//   ended promotions, so this is a note, not a warning. A number only.
//   Without the Vehicle model nothing changes.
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

test('overdue promotions: none is silent, any is a note', () => {
  assert.deepEqual(buildWarnings({ ...base, promotionsOverdue: 0 }), []);
  const one = buildWarnings({ ...base, promotionsOverdue: 1 });
  assert.deepEqual(one.map((w) => [w.code, w.level]), [['promotions_overdue', 'info']]);
  assert.match(one[0].message, /^1 listing has a promotion that ended more than 45 minutes ago and was not cleared\./);
  assert.match(buildWarnings({ ...base, promotionsOverdue: 3 })[0].message, /^3 listings have a promotion that ended/);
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

test('the overview counts promotions that ended over 45 minutes ago', () => withStubs(async () => {
  const asked = [];
  const Vehicle = { countDocuments: async (f) => { asked.push(f); return f.promotedUntil ? 4 : 0; } };
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'), { Vehicle });
  assert.equal(out.promotionsOverdue, 4);
  assert.ok(out.warnings.some((w) => w.code === 'promotions_overdue'));
  const q = asked.find((f) => f.promotedUntil);
  assert.equal(q.promotedUntil.$ne, null);
  assert.equal(q.promotedUntil.$lte.getTime(), new Date('2026-12-25T09:15:00Z').getTime());
  assert.doesNotMatch(JSON.stringify(out), /@|"seller"|"title"|amount/i);
}));

test('without the Vehicle model the number is zero and no note appears', () => withStubs(async () => {
  const out = await _internal.gather(new Date('2026-12-25T10:00:00Z'));
  assert.equal(out.promotionsOverdue, 0);
  assert.ok(!out.warnings.some((w) => w.code === 'promotions_overdue'));
}));

// =============================================================
// END OF FILE: backend/tests/promotionsOverdueWatch.test.js
// PROJECT: Rotavo Motors
// =============================================================