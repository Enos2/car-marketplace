// =============================================================
// FILE: backend/src/models/User.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   User account model for Rotavo Motors. Includes the security
//   fields used by the hardened authentication layer:
//     - failedLoginAttempts / lockedUntil  (account lockout)
//     - tokenVersion                       (instantly invalidates
//                                           every access token)
//     - passwordChangedAt
//     - emailVerifiedAt                    (email verification)
//     - mfa                                (TOTP two-factor; the
//                                           secret is encrypted and
//                                           never returned by queries
//                                           unless explicitly selected)
//     - language                           (English or Kiswahili for
//                                           emails and alerts)
// =============================================================

'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { Schema } = mongoose;

const ROLES = ['buyer', 'seller', 'admin'];
const BCRYPT_COST = 12;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: { type: String, trim: true, default: '' },

    passwordHash: { type: String, required: true, select: false },

    role: { type: String, enum: ROLES, default: 'buyer', index: true },

    verificationStatus: {
      type: String,
      enum: ['unverified', 'pending', 'verified', 'rejected'],
      default: 'unverified',
    },

    // "deleted" = the owner closed the account; personal data has been
    // erased (see accountController). It can never sign in again.
    status: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
      index: true,
    },

    deletedAt: { type: Date, default: null },

    contactPreferences: {
      allowEnquiries: { type: Boolean, default: true },
      showEmail: { type: Boolean, default: false },
      showPhone: { type: Boolean, default: false },
      whatsappEnabled: { type: Boolean, default: false },
      emailNotifications: { type: Boolean, default: true },
    },

    // Language for emails and alerts sent to this person ('en' English, 'sw' Kiswahili)
    language: { type: String, enum: ['en', 'sw'], default: 'en' },

    // Notifications the user switched off (only non-security types can be listed)
    notificationPrefs: {
      muted: { type: [String], default: [] },
      // Opt-in: also email important alerts (needs a verified email address)
      emailAlerts: { type: Boolean, default: false },
    },

    // Seller viewing availability
    viewingAvailability: {
      days: { type: [Number], default: undefined },
      windows: {
        type: [{ start: { type: String }, end: { type: String } }],
        default: undefined,
      },
      slotMinutes: { type: Number, default: 60, min: 15, max: 480 },
      location: { type: String, trim: true, default: '' },
      feeMinor: { type: Number, default: 0, min: 0 },
      feeCurrency: { type: String, enum: ['KES', 'USD'], default: 'KES' },
    },

    lastLoginAt: { type: Date, default: null },

    // ---- Security: lockout -----------------------------------
    failedLoginAttempts: { type: Number, default: 0, min: 0 },
    lockedUntil: { type: Date, default: null },
    lastFailedAt: { type: Date, default: null },

    // ---- Security: sessions ----------------------------------
    // Bumping tokenVersion invalidates every outstanding access token.
    tokenVersion: { type: Number, default: 0, min: 0 },
    passwordChangedAt: { type: Date, default: null },

    // ---- Security: email verification ------------------------
    emailVerifiedAt: { type: Date, default: null },

    // ---- Security: two-factor authentication (TOTP) ----------
    mfa: {
      enabled: { type: Boolean, default: false },
      enabledAt: { type: Date, default: null },
      // Encrypted with AES-256-GCM (see utils/crypto.js).
      secretEnc: { type: String, select: false, default: '' },
      pendingSecretEnc: { type: String, select: false, default: '' },
      // Last accepted TOTP time step; blocks code replay.
      lastUsedStep: { type: Number, default: 0 },
      // SHA-256 hashes of unused backup codes.
      backupCodeHashes: { type: [String], select: false, default: [] },
    },
  },
  { timestamps: true, versionKey: false }
);

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('passwordHash')) return;
  const salt = await bcrypt.genSalt(BCRYPT_COST);
  this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
});

userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(String(plain), this.passwordHash);
};

/**
 * Burn roughly the same CPU time as a real password check. Used when
 * the email does not exist so response timing does not reveal which
 * emails are registered.
 */
let dummyHashPromise = null;
userSchema.statics.dummyVerify = async function dummyVerify(plain) {
  if (!dummyHashPromise) {
    dummyHashPromise = bcrypt.hash('rotavo-motors-dummy-password', BCRYPT_COST);
  }
  const hash = await dummyHashPromise;
  await bcrypt.compare(String(plain), hash);
};

userSchema.methods.isLocked = function isLocked() {
  return !!(this.lockedUntil && this.lockedUntil > new Date());
};

userSchema.methods.registerFailedLogin = function registerFailedLogin() {
  this.failedLoginAttempts = (this.failedLoginAttempts || 0) + 1;
  this.lastFailedAt = new Date();
  if (this.failedLoginAttempts >= 5) {
    // lock for 15 minutes after 5 failures
    this.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
  }
};

userSchema.methods.clearFailedLogins = function clearFailedLogins() {
  this.failedLoginAttempts = 0;
  this.lockedUntil = null;
  this.lastFailedAt = null;
};

userSchema.methods.toJSON = function toJSON() {
  const obj = this.toObject({ virtuals: false });
  delete obj.passwordHash;
  delete obj.failedLoginAttempts;
  delete obj.lockedUntil;
  delete obj.lastFailedAt;
  delete obj.tokenVersion;
  obj.mfa = { enabled: !!(this.mfa && this.mfa.enabled) };
  return obj;
};

const User = mongoose.model('User', userSchema);
User.ROLES = ROLES;

module.exports = User;

// =============================================================
// END OF FILE: backend/src/models/User.js
// PROJECT: Rotavo Motors
// =============================================================