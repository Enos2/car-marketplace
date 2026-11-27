// =============================================================
// FILE: backend/scripts/createAdmin.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Create the FIRST administrator for a real (production)
//   deployment. The development seed (src/jobs/seedUsers.js)
//   deliberately refuses to run in production, so this is the
//   supported way to get your first admin account.
//
//   Usage (from the backend folder, with MONGODB_URI pointing at
//   the database you want to change):
//
//     node scripts/createAdmin.js --email you@example.com --name "Your Name"
//
//   Password:
//     - Set ADMIN_PASSWORD in the environment to choose it, OR
//     - leave it unset and a strong random password is generated
//       and printed ONCE.
//     - It is never read from a command-line argument, because
//       command lines end up in shell history and process lists.
//     - Minimum 14 characters with upper case, lower case and a
//       number (stricter than the 10 required of ordinary users).
//
//   Existing accounts:
//     - If the email already has an account the script STOPS and
//       changes nothing. To make an existing user an administrator
//       add --promote. Promotion never changes their password.
//
//   After the first sign-in the admin is required to set up
//   two-factor authentication when ADMIN_REQUIRE_MFA is on (the
//   default in production).
//
//   Every run that changes data is written to the audit log.
// =============================================================

'use strict';

const path = require('path');
const crypto = require('crypto');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const ADMIN_PASSWORD_MIN = 14;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Read --email, --name, --promote from the command line. */
function parseArgs(argv) {
  const out = { email: '', name: 'Rotavo Admin', promote: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--promote') out.promote = true;
    else if (arg === '--email') out.email = String(argv[(i += 1)] || '').trim().toLowerCase();
    else if (arg === '--name') out.name = String(argv[(i += 1)] || '').trim();
  }
  return out;
}

/** @returns {string[]} what is wrong with the password (empty = acceptable) */
function checkAdminPassword(password) {
  const problems = [];
  const p = typeof password === 'string' ? password : '';
  if (p.length < ADMIN_PASSWORD_MIN) problems.push(`at least ${ADMIN_PASSWORD_MIN} characters`);
  if (p.length > 128) problems.push('at most 128 characters');
  if (!/[A-Z]/.test(p)) problems.push('an uppercase letter');
  if (!/[a-z]/.test(p)) problems.push('a lowercase letter');
  if (!/[0-9]/.test(p)) problems.push('a number');
  return problems;
}

/** A random password that always satisfies checkAdminPassword. */
function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'; // no look-alikes
  const pick = (set) => set[crypto.randomInt(set.length)];
  const chars = [pick('ABCDEFGHJKLMNPQRSTUVWXYZ'), pick('abcdefghijkmnopqrstuvwxyz'), pick('23456789')];
  while (chars.length < 20) chars.push(pick(alphabet));
  // Fisher-Yates shuffle so the guaranteed characters are not always first.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function fail(message) {
  console.error(`\nERROR: ${message}\n`);
  process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!EMAIL_PATTERN.test(args.email)) {
    fail('Give a valid email: node scripts/createAdmin.js --email you@example.com --name "Your Name"');
  }
  if (args.name.length < 2 || args.name.length > 120) fail('--name must be 2 to 120 characters.');

  const supplied = process.env.ADMIN_PASSWORD;
  const generated = !supplied;
  const password = generated ? generatePassword() : supplied;
  if (!generated) {
    const problems = checkAdminPassword(password);
    if (problems.length > 0) fail(`ADMIN_PASSWORD needs: ${problems.join(', ')}.`);
  }

  const mongoose = require('mongoose');
  const User = require('../src/models/User');
  const AuditLog = require('../src/models/AuditLog');

  const uri = process.env.MONGODB_URI;
  if (!uri || !uri.trim()) fail('MONGODB_URI is not set. Check the .env file in the project root.');

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  try {
    const existing = await User.findOne({ email: args.email });

    if (existing && !args.promote) {
      fail(
        `An account for ${args.email} already exists (role: ${existing.role}). Nothing was changed.\n` +
        'To make that existing user an administrator, run again with --promote.'
      );
    }

    if (existing) {
      if (existing.status === 'deleted') fail('That account was closed and cannot be promoted.');
      if (existing.role === 'admin') {
        console.log(`\n${args.email} is already an administrator. Nothing was changed.\n`);
        return;
      }
      existing.role = 'admin';
      existing.status = 'active';
      await existing.save();
      await AuditLog.create({
        actor: null,
        action: 'admin.promoted.cli',
        targetType: 'user',
        targetId: existing._id,
        metadata: { via: 'scripts/createAdmin.js' },
      });
      console.log(`\n${args.email} is now an administrator. Their password was not changed.\n`);
      return;
    }

    const user = await User.create({
      name: args.name,
      email: args.email,
      passwordHash: password, // hashed by the User model before saving
      role: 'admin',
      status: 'active',
      emailVerifiedAt: new Date(),
    });
    await AuditLog.create({
      actor: null,
      action: 'admin.created.cli',
      targetType: 'user',
      targetId: user._id,
      metadata: { via: 'scripts/createAdmin.js' },
    });

    console.log(`\nAdministrator created: ${args.email}`);
    if (generated) {
      console.log('\nTemporary password (shown ONCE, store it safely, then change it after sign-in):');
      console.log(`\n    ${password}\n`);
    } else {
      console.log('Password: the value of ADMIN_PASSWORD.\n');
    }
    console.log('Next: sign in, then set up two-factor authentication when asked.\n');
  } finally {
    await mongoose.disconnect();
  }
}

module.exports = { parseArgs, checkAdminPassword, generatePassword, ADMIN_PASSWORD_MIN };

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nERROR: ${err.message}\n`);
    process.exit(1);
  });
}

// =============================================================
// END OF FILE: backend/scripts/createAdmin.js
// =============================================================
