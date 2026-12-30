// =============================================================
// FILE: backend/tests/topResetAddresses.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin overview lists the five request addresses (IPs) with the most
//   password-reset requests in the last hour, so the reset_flood warning can be
//   followed up. It counts only that action over exactly one hour, includes
//   requests for unknown accounts, is cleaned like the failed sign-in list, and
//   carries no email, name or account.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Message = require('../src/models/Message');
const { buildWarnings } = require('../src/services/securityOverview');
const { _internal } = require('../src/controllers/adminSecurityController');

test('the reset flood message points at the reset-request addresses', () => {
  const w = buildWarnings({ failed24h: 0, locked24h: 0, mfaFailed24h: 0, failed7d: 0, lockedNow: 0, reuseFamilies7d: 0, adminsWithoutMfa: [], topIps: [], resetRequests1h: 40 });
  assert.equal(w.length, 1);
  assert.match(w[0].message, /Check the reset-request addresses below\.$/);
});

test('the overview returns the top reset-request addresses, cleaned and capped', async () => {
  const now = new Date('2026-12-30T07:00:00Z');
  const pipelines = [];
  const orig = { ac: AuditLog.countDocuments, aa: AuditLog.aggregate, uc: User.countDocuments, uf: User.find, rd: RefreshToken.distinct, mc: Message.countDocuments };
  AuditLog.countDocuments = async () => 0;
  AuditLog.aggregate = async (p) => {
    pipelines.push(p);
    const action = p[0].$match.action;
    if (action === 'auth.password.reset.requested') {
      return [{ _id: '203.0.113.5', count: 12 }, { _id: '', count: 99 }, { _id: '198.51.100.2', count: 30 }, null, { _id: '192.0.2.1', count: 0 }];
    }
    return [{ _id: '41.90.1.1', count: 4 }];
  };
  User.countDocuments = async () => 0;
  User.find = () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] });
  RefreshToken.distinct = async () => [];
  Message.countDocuments = async () => 0;
  try {
    const out = await _internal.gather(now);
    assert.deepEqual(out.topResetIps, [{ ip: '198.51.100.2', count: 30 }, { ip: '203.0.113.5', count: 12 }]);
    assert.deepEqual(out.topIps, [{ ip: '41.90.1.1', count: 4 }]);
    const p = pipelines.find((x) => x[0].$match.action === 'auth.password.reset.requested');
    assert.equal(p[0].$match.createdAt.$gte.getTime(), now.getTime() - 3600000);
    assert.deepEqual(p[0].$match.ip, { $ne: '' });
    assert.equal(p[3].$limit, 5);
    assert.doesNotMatch(JSON.stringify(out), /@/);
  } finally {
    AuditLog.countDocuments = orig.ac; AuditLog.aggregate = orig.aa; User.countDocuments = orig.uc;
    User.find = orig.uf; RefreshToken.distinct = orig.rd; Message.countDocuments = orig.mc;
  }
});

// =============================================================
// END OF FILE: backend/tests/topResetAddresses.test.js
// PROJECT: Rotavo Motors
// =============================================================