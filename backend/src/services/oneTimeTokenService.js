// =============================================================
// FILE: backend/src/services/oneTimeTokenService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Create and consume single-use tokens for password reset, email
//   verification and email address change. Raw tokens are returned once
//   (to be put in an email link); only their SHA-256 hash is stored.
//   Consuming a token is atomic, so a link cannot be used twice even when
//   two requests arrive together.
// =============================================================

'use strict';

const OneTimeToken = require('../models/OneTimeToken');
const { randomToken, sha256Hex } = require('../utils/crypto');

/**
 * Create a token and invalidate any earlier unused token of the same kind.
 * `data` is optional text the link carries (the new address, for 'email-change').
 * @returns {Promise<string>} the raw token
 */
async function createToken(userId, purpose, ttlMinutes, ip = '', data = '') {
  const raw = randomToken(32);
  const doc = await OneTimeToken.create({
    user: userId,
    purpose,
    tokenHash: sha256Hex(raw),
    expiresAt: new Date(Date.now() + ttlMinutes * 60 * 1000),
    ip,
    data: String(data || '').slice(0, 320),
  });

  await OneTimeToken.updateMany(
    { user: userId, purpose, usedAt: null, _id: { $ne: doc._id } },
    { $set: { usedAt: new Date() } }
  );
  return raw;
}

/**
 * Atomically consume a token.
 * @returns {Promise<object|null>} the token document, or null when invalid/used/expired
 */
async function consumeToken(raw, purpose) {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 200) return null;
  return OneTimeToken.findOneAndUpdate(
    { tokenHash: sha256Hex(raw), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { new: true }
  );
}

module.exports = { createToken, consumeToken };

// =============================================================
// END OF FILE: backend/src/services/oneTimeTokenService.js
// =============================================================