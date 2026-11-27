// =============================================================
// FILE: backend/src/utils/crypto.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Small, dependency-free cryptographic helpers used by the
//   security layer: hashing, random tokens, HMAC, constant-time
//   comparison, key derivation, and AES-256-GCM encryption for
//   secrets stored at rest (for example two-factor secrets).
//
//   Nothing here talks to the database or the request object.
// =============================================================

'use strict';

const crypto = require('crypto');

/** SHA-256 hex digest of a string. */
function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/** Cryptographically random, URL-safe token. */
function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** HMAC-SHA256 hex digest. */
function hmacHex(secret, value) {
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex');
}

/**
 * Constant-time string comparison. Returns false (never throws)
 * when the inputs differ in length or are not strings.
 */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Derive a 32-byte key from a master secret and a purpose label.
 * Different labels give unrelated keys from the same master secret.
 */
function deriveKey(masterSecret, label) {
  const out = crypto.hkdfSync(
    'sha256',
    Buffer.from(String(masterSecret)),
    Buffer.alloc(0),
    Buffer.from(String(label)),
    32
  );
  return Buffer.from(out);
}

/**
 * Encrypt a UTF-8 string with AES-256-GCM.
 * Output format: v1.<iv>.<authTag>.<ciphertext> (all base64url).
 */
function encryptString(plain, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

/**
 * Decrypt a value produced by encryptString. Throws if the value
 * was tampered with or the key is wrong.
 */
function decryptString(payload, key) {
  const parts = String(payload || '').split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported ciphertext format');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = {
  sha256Hex,
  randomToken,
  hmacHex,
  safeEqual,
  deriveKey,
  encryptString,
  decryptString,
};

// =============================================================
// END OF FILE: backend/src/utils/crypto.js
// =============================================================
