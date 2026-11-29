// =============================================================
// FILE: backend/scripts/makeEnv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One-command LOCAL setup of configuration. Copies .env.example to
//   .env in the project root and fills the secrets with fresh random
//   values (JWT_ACCESS_SECRET, SESSION_SECRET, RECEIPT_SIGNED_URL_SECRET,
//   MFA_ENCRYPTION_KEY). It also creates frontend/.env.local with
//   VITE_API_URL when that file does not exist.
//
//   It NEVER overwrites an existing file. Delete the file yourself if
//   you want a fresh one. For development only; in production set the
//   variables in your hosting dashboard.
//
//   Usage (from the backend folder):  npm run setup:env
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '../..');
const examplePath = path.join(root, '.env.example');
const envPath = path.join(root, '.env');
const frontEnvPath = path.join(root, 'frontend', '.env.local');

function secret(bytes = 48) {
  return crypto.randomBytes(bytes).toString('hex');
}

function setLine(text, key, value) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  if (!re.test(text)) return `${text.trimEnd()}\n${key}=${value}\n`;
  return text.replace(re, `${key}=${value}`);
}

function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('[env] Refusing to run in production. Set variables in your host dashboard.');
    process.exit(1);
  }
  if (!fs.existsSync(examplePath)) {
    console.error(`[env] Cannot find ${examplePath}`);
    process.exit(1);
  }

  if (fs.existsSync(envPath)) {
    console.log(`[env] ${envPath} already exists. Left unchanged.`);
  } else {
    let text = fs.readFileSync(examplePath, 'utf8');
    text = setLine(text, 'JWT_ACCESS_SECRET', secret());
    text = setLine(text, 'SESSION_SECRET', secret());
    text = setLine(text, 'RECEIPT_SIGNED_URL_SECRET', secret());
    text = setLine(text, 'MFA_ENCRYPTION_KEY', secret(32));
    fs.writeFileSync(envPath, text, { mode: 0o600, flag: 'wx' });
    console.log(`[env] Created ${envPath} with new random secrets.`);
  }

  if (fs.existsSync(frontEnvPath)) {
    console.log(`[env] ${frontEnvPath} already exists. Left unchanged.`);
  } else {
    fs.writeFileSync(frontEnvPath, 'VITE_API_URL=http://localhost:5000/api\n', { flag: 'wx' });
    console.log(`[env] Created ${frontEnvPath}`);
  }
}

main();

// =============================================================
// END OF FILE: backend/scripts/makeEnv.js
// PROJECT: Rotavo Motors
// =============================================================
