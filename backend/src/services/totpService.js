// =============================================================
// FILE: backend/src/services/totpService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Time-based one-time passwords (RFC 6238) and backup codes for
//   two-factor authentication. Implemented on Node's built-in
//   crypto, so no extra dependency is required. Compatible with
//   Google Authenticator, Microsoft Authenticator, Authy, 1Password
//   and any other standard TOTP app (SHA-1, 6 digits, 30 seconds).
//
//   Replay protection: verifyTotp returns the matched time step so
//   the caller can reject a code that was already used.
// =============================================================

'use strict';

const crypto = require('crypto');
const { sha256Hex, safeEqual } = require('../utils/crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const DIGITS = 6;

// ---------- base32 (RFC 4648, no padding) --------------------
function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

// ---------- HOTP / TOTP --------------------------------------
function hotp(secretBuffer, counter, digits = DIGITS) {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuffer).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

function timeStep(nowMs = Date.now(), stepSeconds = STEP_SECONDS) {
  return Math.floor(nowMs / 1000 / stepSeconds);
}

/** Generate a fresh 160-bit secret, base32 encoded. */
function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/** Current code for a secret (used by tests and diagnostics). */
function generateTotp(secretBase32, nowMs = Date.now()) {
  return hotp(base32Decode(secretBase32), timeStep(nowMs));
}

/**
 * Verify a user-supplied code, allowing +/- `window` steps of clock drift.
 * @returns {number|null} the matched time step, or null when invalid
 */
function verifyTotp(secretBase32, token, { window = 1, nowMs = Date.now() } = {}) {
  const code = String(token || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return null;

  const secret = base32Decode(secretBase32);
  const current = timeStep(nowMs);
  for (let drift = -window; drift <= window; drift++) {
    const step = current + drift;
    if (step < 0) continue;
    if (safeEqual(hotp(secret, step), code)) return step;
  }
  return null;
}

/** otpauth:// URI understood by authenticator apps. */
function buildOtpauthUri({ secret, account, issuer }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ---------- backup codes -------------------------------------
function normalizeBackupCode(code) {
  return String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// No 0/o/1/l/i so codes are easy to read aloud and type.
const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Returns { plain: string[], hashes: string[] }. Show `plain` once, store `hashes`. */
function generateBackupCodes(count = 8) {
  const plain = [];
  const hashes = [];
  for (let i = 0; i < count; i++) {
    let raw = '';
    for (let j = 0; j < 10; j++) {
      raw += BACKUP_ALPHABET[crypto.randomInt(BACKUP_ALPHABET.length)];
    }
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5)}`;
    plain.push(formatted);
    hashes.push(sha256Hex(normalizeBackupCode(formatted)));
  }
  return { plain, hashes };
}

/**
 * Check a backup code against stored hashes.
 * @returns {string|null} the matching hash (remove it to consume the code)
 */
function matchBackupCode(code, hashes = []) {
  const candidate = sha256Hex(normalizeBackupCode(code));
  return hashes.find((h) => safeEqual(h, candidate)) || null;
}

module.exports = {
  base32Encode,
  base32Decode,
  hotp,
  timeStep,
  generateSecret,
  generateTotp,
  verifyTotp,
  buildOtpauthUri,
  generateBackupCodes,
  matchBackupCode,
};

// =============================================================
// END OF FILE: backend/src/services/totpService.js
// =============================================================
