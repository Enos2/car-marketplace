// =============================================================
// FILE: backend/src/models/RefreshToken.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Server-side record of every refresh token issued. Only the
//   SHA-256 hash of the token is stored, never the token itself.
//
//   Tokens belong to a "family" (one browser session). Each use
//   rotates the token: the old one is revoked and a new one is
//   created in the same family. If a revoked token is presented
//   again, the whole family is revoked (token theft detection).
//
//   Documents expire automatically through a TTL index.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const refreshTokenSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    // One family per signed-in browser/device session.
    family: { type: String, required: true },

    tokenHash: { type: String, required: true, unique: true },

    expiresAt: { type: Date, required: true },

    // Set when the token is rotated, logged out, or revoked.
    revokedAt: { type: Date, default: null },
    revokedReason: {
      type: String,
      enum: ['', 'rotated', 'logout', 'password-change', 'reuse-detected', 'admin', 'session-limit', 'user-revoked'],
      default: '',
    },
    replacedBy: { type: Schema.Types.ObjectId, ref: 'RefreshToken', default: null },

    // When the first token of this family was issued.
    sessionStartedAt: { type: Date, required: true, default: Date.now },
    lastUsedAt: { type: Date, default: Date.now },

    // Whether this session passed two-factor verification.
    mfa: { type: Boolean, default: false },

    ip: { type: String, default: '' },
    userAgent: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ user: 1, family: 1, revokedAt: 1 });
refreshTokenSchema.index({ family: 1 });

module.exports = mongoose.model('RefreshToken', refreshTokenSchema);

// =============================================================
// END OF FILE: backend/src/models/RefreshToken.js
// =============================================================
