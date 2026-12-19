// =============================================================
// FILE: backend/src/services/envCheck.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks a set of environment variables BEFORE you deploy and explains
//   every problem in plain words, so a deploy does not fail with a one-line
//   error. It follows the same rules as config/env.js (which stops the
//   server at start-up) plus the production advice in the README.
//
//   checkEnv(vars, { production }) returns
//     { production, errors: [{ key, message }], warnings: [{ key, message }] }
//   "errors" would stop the server or break the live site; "warnings" are
//   things you should fix before real users arrive.
//
//   It never returns, prints or logs a secret's value: messages only name
//   the variable and say what is wrong (for example how short it is).
//   Pure function: no file, network or process access, so it is tested
//   without any setup.
// =============================================================

'use strict';

const PLACEHOLDER = /^(replace-with|changeme|change-me|your-|example)/i;
const SECRETS = ['JWT_ACCESS_SECRET', 'SESSION_SECRET'];
const OPTIONAL_SECRETS = ['RECEIPT_SIGNED_URL_SECRET', 'MFA_ENCRYPTION_KEY'];
const S3_NEEDED = ['S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'S3_PUBLIC_BASE_URL'];
const MPESA_NEEDED = ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'PAYMENT_CALLBACK_BASE_URL'];

// Same rule as config/env.js: one plain address.
const SINGLE_ADDRESS = /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]{1,200}\.[^\s@,;<>"]{2,}$/;

const text = (vars, key) => (typeof vars[key] === 'string' ? vars[key].trim() : '');

function checkEnv(vars, options = {}) {
  const v = vars || {};
  const production = options.production !== undefined ? !!options.production : text(v, 'NODE_ENV') === 'production';
  const errors = [];
  const warnings = [];
  const error = (key, message) => errors.push({ key, message });
  const warn = (key, message) => warnings.push({ key, message });

  // ---- database ----
  const uri = text(v, 'MONGODB_URI');
  if (!uri) {
    error('MONGODB_URI', 'Not set. Paste the connection string from MongoDB Atlas (it starts with mongodb+srv://).');
  } else if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
    error('MONGODB_URI', 'It must start with mongodb:// or mongodb+srv://.');
  } else if (production && /(localhost|127\.0\.0\.1)/i.test(uri)) {
    error('MONGODB_URI', 'It points at your own computer. The live server cannot reach that: use your MongoDB Atlas connection string.');
  }

  // ---- secrets ----
  for (const key of SECRETS) {
    const value = text(v, key);
    if (!value) error(key, 'Not set. Generate a long random value (see the command at the top of .env.example).');
    else if (PLACEHOLDER.test(value)) error(key, 'Still the example text from .env.example. Replace it with a long random value.');
    else if (value.length < 16) error(key, `Too short (${value.length} characters). Use at least 32 random characters.`);
    else if (production && value.length < 32) warn(key, `Short (${value.length} characters). Use at least 32 random characters.`);
  }
  for (const key of OPTIONAL_SECRETS) {
    const value = text(v, key);
    if (value && (PLACEHOLDER.test(value) || value.length < 16)) {
      error(key, PLACEHOLDER.test(value) ? 'Still the example text. Replace it with a long random value or leave it empty.' : `Too short (${value.length} characters).`);
    } else if (!value && production) {
      warn(key, key === 'MFA_ENCRYPTION_KEY'
        ? 'Not set, so two-factor secrets are encrypted with a key derived from SESSION_SECRET. Set a separate random value.'
        : 'Not set, so receipt links are signed with SESSION_SECRET. Set a separate random value.');
    }
  }
  const jwt = text(v, 'JWT_ACCESS_SECRET');
  const session = text(v, 'SESSION_SECRET');
  if (production && jwt && jwt === session) warn('SESSION_SECRET', 'It is the same as JWT_ACCESS_SECRET. Use two different values.');

  // ---- site address and cookies ----
  const client = text(v, 'CLIENT_URL');
  if (production) {
    if (!client) {
      error('CLIENT_URL', 'Not set. Use your website address, for example https://rotavo-motors.web.app (otherwise the browser is blocked from the API).');
    } else {
      for (const origin of client.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!origin.startsWith('https://')) warn('CLIENT_URL', `${origin} is not https.`);
        if (origin.endsWith('/')) warn('CLIENT_URL', `${origin} ends with a slash. Remove it.`);
        if (/localhost|127\.0\.0\.1/.test(origin)) warn('CLIENT_URL', `${origin} is a local address. Use your live website address.`);
      }
    }
    const sameSite = text(v, 'COOKIE_SAMESITE').toLowerCase();
    if (sameSite !== 'none') {
      warn('COOKIE_SAMESITE', 'Set it to none when the website (Firebase) and the API (Render) are on different addresses, or people cannot stay signed in.');
    }
  }
  const sameSiteValue = text(v, 'COOKIE_SAMESITE').toLowerCase();
  if (sameSiteValue && !['lax', 'strict', 'none'].includes(sameSiteValue)) error('COOKIE_SAMESITE', 'Must be lax, strict or none.');

  // ---- photos ----
  const storage = (text(v, 'STORAGE_DRIVER') || 'local').toLowerCase();
  if (!['local', 's3'].includes(storage)) {
    error('STORAGE_DRIVER', 'Must be local or s3.');
  } else if (storage === 's3') {
    const absent = S3_NEEDED.filter((k) => !text(v, k));
    if (absent.length) error('STORAGE_DRIVER', `It is s3, so these must also be set: ${absent.join(', ')}.`);
  } else if (production) {
    warn('STORAGE_DRIVER', 'It is local: photos are kept on the server disk and are lost whenever Render restarts. Use s3 for real users.');
  }

  // ---- email ----
  if (production) {
    if (!text(v, 'SMTP_HOST')) warn('SMTP_HOST', 'Not set, so verification, password-reset and alert emails cannot be sent.');
    if (!text(v, 'ALERT_EMAIL')) warn('ALERT_EMAIL', 'Not set, so a burst of server errors will only be written to the log.');
    const support = text(v, 'SUPPORT_EMAIL');
    if (!support) warn('SUPPORT_EMAIL', 'Not set, so account emails (suspended, account closed) tell people to find the contact on the website instead of giving an address.');
    else if (!SINGLE_ADDRESS.test(support)) warn('SUPPORT_EMAIL', 'It is not one plain address (no spaces, no list, no name in angle brackets), so the server ignores it.');
  }

  // ---- payments ----
  const provider = text(v, 'PAYMENT_PROVIDER').toLowerCase();
  if (provider && !['mpesa', 'mock'].includes(provider)) error('PAYMENT_PROVIDER', 'Must be mpesa, mock or empty.');
  if (provider === 'mock' && production) error('PAYMENT_PROVIDER', 'mock is for development only and is refused on a live server.');
  if (provider === 'mpesa') {
    const absent = MPESA_NEEDED.filter((k) => !text(v, k));
    if (absent.length) warn('PAYMENT_PROVIDER', `It is mpesa, but these are not set: ${absent.join(', ')}.`);
    if (production && !text(v, 'PAYMENT_WEBHOOK_SECRET')) warn('PAYMENT_WEBHOOK_SECRET', 'Not set. Set a long random value to sign the M-Pesa result address.');
  }

  return { production, errors, warnings };
}

module.exports = { checkEnv };

// =============================================================
// END OF FILE: backend/src/services/envCheck.js
// PROJECT: Rotavo Motors
// =============================================================