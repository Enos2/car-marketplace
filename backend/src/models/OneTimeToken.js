// =============================================================
// FILE: backend/src/models/OneTimeToken.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Single-use tokens for password reset, email verification and
//   email address change. Only the SHA-256 hash is stored. A token can
//   be consumed once and expires automatically (TTL index).
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const PURPOSES = ['password-reset', 'email-verify', 'email-change'];

const oneTimeTokenSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    purpose: { type: String, enum: PURPOSES, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    ip: { type: String, default: '' },
    // Extra data the link carries. For 'email-change' it is the NEW address; empty for the other kinds.
    data: { type: String, default: '', maxlength: 320 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

oneTimeTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
oneTimeTokenSchema.index({ user: 1, purpose: 1, usedAt: 1 });

const OneTimeToken = mongoose.model('OneTimeToken', oneTimeTokenSchema);
OneTimeToken.PURPOSES = PURPOSES;

module.exports = OneTimeToken;

// =============================================================
// END OF FILE: backend/src/models/OneTimeToken.js
// =============================================================