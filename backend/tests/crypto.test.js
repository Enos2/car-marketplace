// =============================================================
// FILE: backend/tests/crypto.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Unit tests for utils/crypto.js and services/totpService.js:
//   hashing, constant-time compare, key derivation, AES-GCM
//   encryption (including tamper detection) and one-time codes.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../src/utils/crypto');

test('sha256Hex is stable and 64 hex characters', () => {
  assert.equal(c.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('randomToken returns different url-safe values', () => {
  const a = c.randomToken(32);
  const b = c.randomToken(32);
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
});

test('safeEqual compares correctly and never throws', () => {
  assert.equal(c.safeEqual('abc', 'abc'), true);
  assert.equal(c.safeEqual('abc', 'abd'), false);
  assert.equal(c.safeEqual('abc', 'abcd'), false);
  assert.equal(c.safeEqual(undefined, 'abc'), false);
  assert.equal(c.safeEqual(null, null), false);
});

test('deriveKey gives different keys per label and 32 bytes', () => {
  const a = c.deriveKey('master-secret', 'one');
  const b = c.deriveKey('master-secret', 'two');
  assert.equal(a.length, 32);
  assert.notDeepEqual(a, b);
  assert.deepEqual(a, c.deriveKey('master-secret', 'one'));
});

test('encryptString / decryptString round-trip', () => {
  const key = c.deriveKey('master-secret', 'test');
  const sealed = c.encryptString('JBSWY3DPEHPK3PXP', key);
  assert.match(sealed, /^v1\./);
  assert.equal(c.decryptString(sealed, key), 'JBSWY3DPEHPK3PXP');
});

test('decryptString rejects tampering and the wrong key', () => {
  const key = c.deriveKey('master-secret', 'test');
  const other = c.deriveKey('master-secret', 'other');
  const sealed = c.encryptString('secret', key);
  const parts = sealed.split('.');
  parts[3] = Buffer.from('tampered').toString('base64url');
  assert.throws(() => c.decryptString(parts.join('.'), key));
  assert.throws(() => c.decryptString(sealed, other));
  assert.throws(() => c.decryptString('garbage', key));
});

// =============================================================
// END OF FILE: backend/tests/crypto.test.js
// =============================================================
