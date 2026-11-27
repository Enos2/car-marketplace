// =============================================================
// FILE: backend/src/jobs/seedUsers.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Creates the initial Rotavo Motors admin account (and an optional
//   buyer test account) for LOCAL DEVELOPMENT. Safe to re-run: skips
//   accounts that already exist. Never deletes users. Refuses to run
//   when NODE_ENV=production.
//
//   No password is stored in this file. Passwords come from:
//     SEED_ADMIN_PASSWORD / SEED_BUYER_PASSWORD   (if you set them), or
//     a fresh random password printed ONCE in the terminal.
//   Emails can be changed with SEED_ADMIN_EMAIL / SEED_BUYER_EMAIL.
//
// Usage:
//   cd backend
//   node src/jobs/seedUsers.js
// =============================================================

'use strict';

const path = require('path');
const crypto = require('crypto');

require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');

const ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || 'admin@rotavo.local').toLowerCase();
const ADMIN_NAME = 'Platform Admin';
const BUYER_EMAIL = (process.env.SEED_BUYER_EMAIL || 'buyer@rotavo.local').toLowerCase();
const BUYER_NAME = 'Demo Buyer';

/** 20 random characters that always satisfy upper/lower/digit/symbol rules. */
function randomPassword() {
  return `${crypto.randomBytes(12).toString('base64url')}Aa1!`;
}

async function upsertUser({ name, email, password, role, verificationStatus }) {
  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`[seed] User already exists: ${email} (password unchanged)`);
    return { user: existing, created: false };
  }
  const user = await User.create({
    name,
    email,
    passwordHash: password, // hashed by the User model before saving
    role,
    verificationStatus: verificationStatus || 'unverified',
    emailVerifiedAt: new Date(),
  });
  console.log(`[seed] Created ${role}: ${email}`);
  if (role === 'seller') {
    await SellerProfile.create({ user: user._id, sellerType: 'private' });
  }
  return { user, created: true };
}

async function seed() {
  try {
    if (process.env.NODE_ENV === 'production') {
      console.error('[seed] Refusing to run against production');
      process.exit(1);
    }

    if (/^mongodb\+srv:/i.test(process.env.MONGODB_URI || '') && process.env.SEED_ALLOW_REMOTE !== 'true') {
      console.error('[seed] MONGODB_URI is a remote cluster. Set SEED_ALLOW_REMOTE=true only if you are sure.');
      process.exit(1);
    }

    await connectDB();

    const adminPassword = process.env.SEED_ADMIN_PASSWORD || randomPassword();
    const buyerPassword = process.env.SEED_BUYER_PASSWORD || randomPassword();

    const admin = await upsertUser({
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      password: adminPassword,
      role: 'admin',
    });
    const buyer = await upsertUser({
      name: BUYER_NAME,
      email: BUYER_EMAIL,
      password: buyerPassword,
      role: 'buyer',
    });

    console.log('[seed] Done.');
    if (admin.created) console.log(`[seed] Admin login: ${ADMIN_EMAIL} / ${adminPassword}`);
    if (buyer.created) console.log(`[seed] Buyer login: ${BUYER_EMAIL} / ${buyerPassword}`);
    if (admin.created || buyer.created) {
      console.log('[seed] Save these now. They are not stored anywhere and will not be shown again.');
    }

    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('[seed] Failed:', err.message);
    await disconnectDB();
    process.exit(1);
  }
}

seed();

// =============================================================
// END OF FILE: backend/src/jobs/seedUsers.js
// =============================================================
