// =============================================================
// FILE: backend/tests/sellerVerification.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for seller verification rules (no database needed):
//   input validation, encryption of the ID number, the masked view,
//   and the status transitions.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const svc = require('../src/services/sellerVerificationService');
const { reviewVerificationRules } = require('../src/validators/verificationValidators');

test('normalizeId: removes spaces and dashes, upper-cases', () => {
  assert.equal(svc.normalizeId(' 12 345-678 '), '12345678');
  assert.equal(svc.normalizeId('ab-1234'), 'AB1234');
  assert.equal(svc.normalizeId(null), '');
});

test('validateSubmission: private seller needs name and ID only', () => {
  const r = svc.validateSubmission({ legalName: '  Jane   Wanjiru ', nationalId: '12 345 678' }, 'private');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { legalName: 'Jane Wanjiru', nationalId: '12345678', businessRegNumber: '' });
});

test('validateSubmission: rejects bad name, short ID and junk characters', () => {
  const r = svc.validateSubmission({ legalName: '<b>x</b>', nationalId: '12*' }, 'private');
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors.map((e) => e.field).sort(), ['legalName', 'nationalId']);
  assert.equal(svc.validateSubmission(null, 'private').ok, false);
});

test('validateSubmission: dealers must give a registration number', () => {
  const base = { legalName: 'Kamau Motors Ltd', nationalId: 'A1234567' };
  const missing = svc.validateSubmission(base, 'dealer');
  assert.equal(missing.ok, false);
  assert.equal(missing.errors[0].field, 'businessRegNumber');
  const ok = svc.validateSubmission({ ...base, businessRegNumber: 'pvt-ab12cd' }, 'dealer');
  assert.equal(ok.ok, true);
  assert.equal(ok.value.businessRegNumber, 'PVT-AB12CD');
});

test('validateSubmission: non-string input cannot sneak through (operator objects)', () => {
  const r = svc.validateSubmission({ legalName: { $ne: '' }, nationalId: { $gt: '' } }, 'private');
  assert.equal(r.ok, false);
});

test('sealIdentity / openIdentity: round trip, no plain text stored', () => {
  const sealed = svc.sealIdentity('12345678');
  assert.ok(!sealed.nationalIdEnc.includes('12345678'));
  assert.equal(sealed.nationalIdLast3, '678');
  assert.match(sealed.identityHash, /^[0-9a-f]{64}$/);
  assert.equal(svc.openIdentity(sealed.nationalIdEnc), '12345678');
});

test('sealIdentity: same ID gives the same hash, but a fresh ciphertext each time', () => {
  const a = svc.sealIdentity('ID778899');
  const b = svc.sealIdentity('ID778899');
  assert.equal(a.identityHash, b.identityHash);
  assert.notEqual(a.nationalIdEnc, b.nationalIdEnc);
  assert.notEqual(a.identityHash, svc.sealIdentity('ID778898').identityHash);
});

test('openIdentity: tampered data is refused', () => {
  const { nationalIdEnc } = svc.sealIdentity('12345678');
  const bad = nationalIdEnc.slice(0, -4) + (nationalIdEnc.endsWith('AAAA') ? 'BBBB' : 'AAAA');
  assert.throws(() => svc.openIdentity(bad));
});

test('maskId: shows only the last 3 characters', () => {
  assert.equal(svc.maskId('678'), '*****678');
  assert.equal(svc.maskId(''), '');
  assert.equal(svc.maskId(undefined), '');
});

test('assertCanSubmit: blocked while pending or verified, allowed otherwise', () => {
  assert.throws(() => svc.assertCanSubmit('pending'), (e) => e.status === 409 && e.code === 'VERIFICATION_PENDING');
  assert.throws(() => svc.assertCanSubmit('verified'), (e) => e.status === 409 && e.code === 'ALREADY_VERIFIED');
  assert.doesNotThrow(() => svc.assertCanSubmit('unverified'));
  assert.doesNotThrow(() => svc.assertCanSubmit('rejected'));
});

test('nextStatus: only the allowed transitions work', () => {
  assert.equal(svc.nextStatus('pending', 'approve'), 'verified');
  assert.equal(svc.nextStatus('pending', 'reject'), 'rejected');
  assert.equal(svc.nextStatus('verified', 'revoke'), 'unverified');
  for (const [from, action] of [
    ['unverified', 'approve'], ['rejected', 'approve'], ['verified', 'approve'],
    ['pending', 'revoke'], ['verified', 'reject'], ['pending', 'bogus'],
  ]) {
    assert.throws(() => svc.nextStatus(from, action), (e) => e.status === 409 && e.code === 'INVALID_TRANSITION');
  }
});

async function runRules(body) {
  const req = { body, params: { id: '507f1f77bcf86cd799439011' }, query: {}, headers: {} };
  for (const rule of reviewVerificationRules) await rule.run(req);
  const { validationResult } = require('express-validator');
  return validationResult(req).array().map((e) => e.msg);
}

test('review rules: reject and revoke need a reason of 5+ characters; approve does not', async () => {
  assert.equal((await runRules({ action: 'approve' })).length, 0);
  assert.ok((await runRules({ action: 'reject' })).length > 0);
  assert.ok((await runRules({ action: 'revoke', reason: 'abc' })).length > 0);
  assert.equal((await runRules({ action: 'reject', reason: 'ID does not match name' })).length, 0);
  assert.ok((await runRules({ action: 'delete', reason: 'whatever it is' })).length > 0);
});

// =============================================================
// END OF FILE: backend/tests/sellerVerification.test.js
// =============================================================
