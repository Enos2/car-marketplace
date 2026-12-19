// =============================================================
// FILE: backend/src/config/env.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Validates environment variables at startup and exports a
//   frozen configuration object. Fails fast when something
//   required is missing, or when a production deployment is
//   using placeholder or weak secrets.
//
//   Rotavo Motors specifics handled here:
//     - CLIENT_URL may list several allowed origins (comma
//       separated) for CORS and CSRF origin checks.
//     - Cookie policy (SameSite, Secure, Domain).
//     - Keys for CSRF and two-factor secrets are derived from
//       SESSION_SECRET unless explicit keys are provided.
//     - Paid viewings are hard-disabled until a verified payment
//       provider integration exists.
//     - Paid promotions: PROMOTION_PRICE_KES (0 = free), PAYMENT_PROVIDER
//       ('mpesa' or development-only 'mock'), the M-Pesa credentials and
//       the callback address. The mock provider is refused in production.
//     - isHosted: true on Render, Heroku, Fly, Cloud Run, Railway or
//       Vercel. Hosted without NODE_ENV=production gives a loud warning
//       and keeps development-only behaviour (printing emails) off.
//     - PASSWORD_BREACH_CHECK: refuse breached passwords (on in production).
//     - SUPPORT_EMAIL (optional): the contact address given in account
//       emails. Only one plain address is accepted; anything else is
//       ignored (so it can never inject mail headers).
// =============================================================

'use strict';

const { deriveKey } = require('../utils/crypto');

const REQUIRED = [
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'SESSION_SECRET',
];

const OPTIONAL_DEFAULTS = {
  NODE_ENV: 'development',
  PORT: '5000',
  CLIENT_URL: 'http://localhost:5173',
  APP_NAME: 'Rotavo Motors',
  JWT_ACCESS_EXPIRES: '15m',
  JWT_REFRESH_EXPIRES: '7d',
  EXCHANGE_RATE_BASE: 'USD',
  EXCHANGE_RATE_TARGET: 'KES',
  EXCHANGE_RATE_MAX_AGE_MINUTES: '120',

  // Viewings / booking
  VIEWING_REVIEW_WINDOW_HOURS: '24',
  LISTING_EXPIRY_ENABLED: 'true',
  OFFER_EXPIRY_ENABLED: 'true',
  LISTING_LIFETIME_DAYS: '60',
  LISTING_REMINDER_DAYS: '7',
  LISTING_MAX_RENEWALS: '6',
  PROMOTION_DAYS: '7',
  PROMOTION_MAX_ACTIVE: '2',
  PROMOTION_PRICE_KES: '0',
  PAYMENT_PENDING_MINUTES: '10',
  MPESA_ENV: 'sandbox',
  VIEWING_SWEEP_ENABLED: 'true',
  VIEWING_SWEEP_INTERVAL_MINUTES: '15',
  VIEWING_TZ_OFFSET_MINUTES: '180', // Kenya (EAT, UTC+3)
  VIEWING_MIN_LEAD_MINUTES: '60',
  VIEWING_MAX_DAYS_AHEAD: '60',

  // Auctions
  AUCTION_ANTI_SNIPE_WINDOW_SECONDS: '120',
  AUCTION_EXTENSION_SECONDS: '120',
  AUCTION_MAX_EXTENSIONS: '10',

  // Payments (paid promotions; paid viewings are disabled in code)
  PAYMENT_PROVIDER: '',
  PAYMENT_WEBHOOK_SECRET: '',

  // Receipt signed URLs
  RECEIPT_SIGNED_URL_EXPIRES_MINUTES: '30',

  // Media
  STORAGE_DRIVER: 'local',
  MAX_VEHICLE_IMAGES: '20',
  MAX_USER_STORAGE_MB: '500',
};

const PLACEHOLDER_PATTERN = /^(replace-with|changeme|change-me|your-|example)/i;

function fatal(message) {
  console.error(`[env] ${message}`);
  process.exit(1);
}

/** '15m' | '12h' | '7d' | '30s' -> milliseconds. */
function parseDurationMs(value, label) {
  const match = /^(\d+)\s*(s|m|h|d)$/i.exec(String(value).trim());
  if (!match) {
    return fatal(`${label} must look like 30s, 15m, 12h or 7d (got "${value}")`);
  }
  const n = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const factor = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
  return n * factor;
}

function parseBool(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  return ['true', '1', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function parseOrigins(raw) {
  const origins = String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      let url;
      try {
        url = new URL(s);
      } catch {
        return fatal(`CLIENT_URL contains an invalid URL: "${s}"`);
      }
      if (!['http:', 'https:'].includes(url.protocol)) {
        return fatal(`CLIENT_URL must use http or https: "${s}"`);
      }
      return url.origin;
    });
  if (origins.length === 0) fatal('CLIENT_URL must contain at least one origin');
  return [...new Set(origins)];
}

function resolveMfaKey(explicit, sessionSecret) {
  if (explicit) {
    if (/^[0-9a-f]{64}$/i.test(explicit)) return Buffer.from(explicit, 'hex');
    return deriveKey(explicit, 'rotavo:mfa:explicit:v1');
  }
  return deriveKey(sessionSecret, 'rotavo:mfa:v1');
}

function loadEnv() {
  const missing = REQUIRED.filter((key) => {
    const value = process.env[key];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missing.length > 0) {
    fatal(`Missing required variables: ${missing.join(', ')}`);
  }

  for (const [key, value] of Object.entries(OPTIONAL_DEFAULTS)) {
    if (process.env[key] === undefined || process.env[key].trim() === '') {
      process.env[key] = value;
    }
  }

  const isProd = process.env.NODE_ENV === 'production';
  const warnings = [];

  // Running on a hosting service (Render, Heroku, Fly, Cloud Run, Railway, Vercel)
  // without NODE_ENV=production means development behaviour on a public server.
  const isHosted = ['RENDER', 'DYNO', 'FLY_APP_NAME', 'K_SERVICE', 'RAILWAY_ENVIRONMENT', 'VERCEL'].some(
    (k) => !!process.env[k]
  );
  if (isHosted && !isProd) {
    warnings.push(
      'This looks like a hosting service but NODE_ENV is not "production". Development behaviour is active: ' +
        'looser cookies and secret checks. Set NODE_ENV=production in the host\'s Environment tab now.'
    );
  }

  // ---- secrets sanity ------------------------------------------
  const secretKeys = ['JWT_ACCESS_SECRET', 'SESSION_SECRET'];
  if (process.env.RECEIPT_SIGNED_URL_SECRET) secretKeys.push('RECEIPT_SIGNED_URL_SECRET');
  if (process.env.MFA_ENCRYPTION_KEY) secretKeys.push('MFA_ENCRYPTION_KEY');

  for (const key of secretKeys) {
    const value = process.env[key];
    if (PLACEHOLDER_PATTERN.test(value) || value.length < 16) {
      const msg = `${key} is a placeholder or shorter than 16 characters. Generate a long random value.`;
      if (isProd) fatal(msg);
      warnings.push(msg);
    } else if (isProd && value.length < 32) {
      warnings.push(`${key} is shorter than 32 characters. Use at least 32 random characters.`);
    }
  }

  if (isProd && process.env.JWT_ACCESS_SECRET === process.env.SESSION_SECRET) {
    warnings.push('JWT_ACCESS_SECRET and SESSION_SECRET are identical. Use different values.');
  }

  // ---- origins and cookies ------------------------------------
  const clientOrigins = parseOrigins(process.env.CLIENT_URL);

  const sameSite = (process.env.COOKIE_SAMESITE || (isProd ? 'none' : 'lax')).toLowerCase();
  if (!['lax', 'strict', 'none'].includes(sameSite)) {
    fatal('COOKIE_SAMESITE must be lax, strict or none');
  }
  const cookieSecure = sameSite === 'none' ? true : parseBool(process.env.COOKIE_SECURE, isProd);

  if (isProd) {
    for (const origin of clientOrigins) {
      if (!origin.startsWith('https://')) {
        warnings.push(`CLIENT_URL origin ${origin} is not HTTPS.`);
      }
    }
  }

  // ---- storage -------------------------------------------------
  const storageDriver = process.env.STORAGE_DRIVER.toLowerCase();
  if (!['local', 's3'].includes(storageDriver)) {
    fatal('STORAGE_DRIVER must be local or s3');
  }
  if (storageDriver === 's3') {
    const need = ['S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'S3_PUBLIC_BASE_URL'];
    const absent = need.filter((k) => !process.env[k] || process.env[k].trim() === '');
    if (absent.length > 0) {
      fatal(`STORAGE_DRIVER=s3 requires: ${absent.join(', ')}`);
    }
  } else if (isProd) {
    warnings.push(
      'STORAGE_DRIVER=local: uploaded photos are stored on this server\'s disk and will be lost on ephemeral hosts. Use STORAGE_DRIVER=s3 for production.'
    );
  }

  const adminRequireMfa = parseBool(process.env.ADMIN_REQUIRE_MFA, isProd);
  if (!process.env.MFA_ENCRYPTION_KEY && isProd) {
    warnings.push('MFA_ENCRYPTION_KEY is not set; two-factor secrets are encrypted with a key derived from SESSION_SECRET.');
  }

  const paymentProvider = (process.env.PAYMENT_PROVIDER || '').trim().toLowerCase();
  if (paymentProvider && !['mpesa', 'mock'].includes(paymentProvider)) {
    fatal(`PAYMENT_PROVIDER must be "mpesa", "mock" or empty (got "${paymentProvider}")`);
  }
  if (paymentProvider === 'mock' && isProd) {
    fatal('PAYMENT_PROVIDER=mock is for development only and cannot be used in production');
  }
  const promotionPrice = parseInt(process.env.PROMOTION_PRICE_KES, 10) || 0;
  if (promotionPrice > 0 && !paymentProvider) {
    warnings.push('PROMOTION_PRICE_KES is set but PAYMENT_PROVIDER is empty: promoting will be unavailable until a provider is configured.');
  }
  if (paymentProvider === 'mpesa') {
    const missing = ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'PAYMENT_CALLBACK_BASE_URL']
      .filter((k) => !process.env[k]);
    if (missing.length) warnings.push(`PAYMENT_PROVIDER=mpesa but these are not set: ${missing.join(', ')}`);
    if (isProd && !process.env.PAYMENT_WEBHOOK_SECRET) {
      warnings.push('PAYMENT_WEBHOOK_SECRET is not set; the callback signing key is derived from SESSION_SECRET. Set it explicitly in production.');
    }
  }

  const env = {
    NODE_ENV: process.env.NODE_ENV,
    PORT: parseInt(process.env.PORT, 10),
    APP_NAME: process.env.APP_NAME,

    CLIENT_URL: process.env.CLIENT_URL,
    CLIENT_ORIGINS: Object.freeze(clientOrigins),
    APP_URL: clientOrigins[0],

    MONGODB_URI: process.env.MONGODB_URI,

    // ---- Auth ---------------------------------------------------
    JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
    JWT_ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES,
    JWT_REFRESH_EXPIRES: process.env.JWT_REFRESH_EXPIRES,
    ACCESS_TOKEN_MS: parseDurationMs(process.env.JWT_ACCESS_EXPIRES, 'JWT_ACCESS_EXPIRES'),
    REFRESH_TOKEN_MS: parseDurationMs(process.env.JWT_REFRESH_EXPIRES, 'JWT_REFRESH_EXPIRES'),
    SESSION_SECRET: process.env.SESSION_SECRET,
    CSRF_SECRET: deriveKey(process.env.SESSION_SECRET, 'rotavo:csrf:v1').toString('hex'),
    MFA_KEY: resolveMfaKey(process.env.MFA_ENCRYPTION_KEY, process.env.SESSION_SECRET),
    MAX_SESSIONS_PER_USER: 10,

    ADMIN_REQUIRE_MFA: adminRequireMfa,
    // Refuse new passwords that appear in public breaches (k-anonymity range lookup).
    // On in production, off elsewhere unless PASSWORD_BREACH_CHECK=true.
    PASSWORD_BREACH_CHECK: parseBool(process.env.PASSWORD_BREACH_CHECK, isProd),
    REQUIRE_VERIFIED_EMAIL: parseBool(process.env.REQUIRE_VERIFIED_EMAIL, false),

    // ---- Cookies ------------------------------------------------
    COOKIE_SAMESITE: sameSite,
    COOKIE_SECURE: cookieSecure,
    COOKIE_DOMAIN: process.env.COOKIE_DOMAIN || undefined,
    REFRESH_COOKIE_PATH: process.env.REFRESH_COOKIE_PATH || '/api/auth',

    // ---- Media --------------------------------------------------
    STORAGE_DRIVER: storageDriver,
    S3_ENDPOINT: process.env.S3_ENDPOINT || '',
    S3_REGION: process.env.S3_REGION || 'auto',
    S3_BUCKET: process.env.S3_BUCKET || '',
    S3_ACCESS_KEY: process.env.S3_ACCESS_KEY || '',
    S3_SECRET_KEY: process.env.S3_SECRET_KEY || '',
    S3_PUBLIC_BASE_URL: (process.env.S3_PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    MAX_VEHICLE_IMAGES: parseInt(process.env.MAX_VEHICLE_IMAGES, 10),
    // Total photo storage per user in MB (0 = no limit; admins are exempt)
    MAX_USER_STORAGE_MB: parseInt(process.env.MAX_USER_STORAGE_MB, 10),

    // ---- Email --------------------------------------------------
    SMTP_HOST: process.env.SMTP_HOST || '',
    SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
    SMTP_USER: process.env.SMTP_USER || '',
    SMTP_PASS: process.env.SMTP_PASS || '',
    SMTP_SECURE: parseBool(process.env.SMTP_SECURE, false),
    EMAIL_FROM: process.env.EMAIL_FROM || `${process.env.APP_NAME} <no-reply@localhost>`,
    // Where people can reach the team. Optional; shown in account emails. A value that is
    // not a plain address (spaces, line breaks, several addresses) is ignored.
    SUPPORT_EMAIL: /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]{1,200}\.[^\s@,;<>"]{2,}$/.test((process.env.SUPPORT_EMAIL || '').trim())
      ? process.env.SUPPORT_EMAIL.trim()
      : '',

    // ---- Exchange rates -----------------------------------------
    EXCHANGE_RATE_API_KEY: process.env.EXCHANGE_RATE_API_KEY || '',
    EXCHANGE_RATE_BASE: process.env.EXCHANGE_RATE_BASE,
    EXCHANGE_RATE_TARGET: process.env.EXCHANGE_RATE_TARGET,
    EXCHANGE_RATE_MAX_AGE_MINUTES: parseInt(process.env.EXCHANGE_RATE_MAX_AGE_MINUTES, 10),

    // ---- Viewings -----------------------------------------------
    VIEWING_REVIEW_WINDOW_HOURS: parseInt(process.env.VIEWING_REVIEW_WINDOW_HOURS, 10),
    LISTING_EXPIRY_ENABLED: process.env.LISTING_EXPIRY_ENABLED === 'true',
    OFFER_EXPIRY_ENABLED: process.env.OFFER_EXPIRY_ENABLED === 'true',
    LISTING_LIFETIME_DAYS: Math.max(1, parseInt(process.env.LISTING_LIFETIME_DAYS, 10)),
    LISTING_REMINDER_DAYS: Math.max(0, parseInt(process.env.LISTING_REMINDER_DAYS, 10)),
    LISTING_MAX_RENEWALS: Math.max(0, parseInt(process.env.LISTING_MAX_RENEWALS, 10)),
    PROMOTION_DAYS: Math.max(1, parseInt(process.env.PROMOTION_DAYS, 10)),
    PROMOTION_MAX_ACTIVE: Math.max(0, parseInt(process.env.PROMOTION_MAX_ACTIVE, 10)),
    VIEWING_SWEEP_ENABLED: process.env.VIEWING_SWEEP_ENABLED === 'true',
    VIEWING_SWEEP_INTERVAL_MINUTES: parseInt(process.env.VIEWING_SWEEP_INTERVAL_MINUTES, 10),
    VIEWING_TZ_OFFSET_MINUTES: parseInt(process.env.VIEWING_TZ_OFFSET_MINUTES, 10),
    VIEWING_MIN_LEAD_MINUTES: parseInt(process.env.VIEWING_MIN_LEAD_MINUTES, 10),
    VIEWING_MAX_DAYS_AHEAD: parseInt(process.env.VIEWING_MAX_DAYS_AHEAD, 10),

    // ---- Auctions -----------------------------------------------
    AUCTION_ANTI_SNIPE_WINDOW_SECONDS: parseInt(process.env.AUCTION_ANTI_SNIPE_WINDOW_SECONDS, 10),
    AUCTION_EXTENSION_SECONDS: parseInt(process.env.AUCTION_EXTENSION_SECONDS, 10),
    AUCTION_MAX_EXTENSIONS: parseInt(process.env.AUCTION_MAX_EXTENSIONS, 10),

    // ---- Payments -----------------------------------------------
    // Deliberately not configurable: no payment provider, signed
    // webhook handling, refunds or reconciliation exist yet, so
    // paid viewings must stay off. Enable only after that work ships.
    PAID_VIEWINGS_ENABLED: false,
    // Promotions can be paid for. PROMOTION_PRICE_KES is in whole shillings;
    // 0 keeps promotions free (the old behaviour). PAYMENT_PROVIDER is
    // '' (none), 'mpesa' (Safaricom Daraja STK push) or 'mock' (development only).
    PROMOTION_PRICE_KES: Math.max(0, parseInt(process.env.PROMOTION_PRICE_KES, 10) || 0),
    PAYMENT_PROVIDER: paymentProvider,
    PAYMENT_PENDING_MINUTES: Math.max(2, parseInt(process.env.PAYMENT_PENDING_MINUTES, 10) || 10),
    // Signs the secret part of each callback URL. Falls back to a key derived from SESSION_SECRET.
    PAYMENT_WEBHOOK_SECRET:
      process.env.PAYMENT_WEBHOOK_SECRET || deriveKey(process.env.SESSION_SECRET, 'rotavo:payment-webhook:v1').toString('hex'),
    // Public https address of THIS API, where Safaricom sends the result (no trailing slash).
    PAYMENT_CALLBACK_BASE_URL: (process.env.PAYMENT_CALLBACK_BASE_URL || '').replace(/\/+$/, ''),
    MPESA_ENV: process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox',
    MPESA_CONSUMER_KEY: process.env.MPESA_CONSUMER_KEY || '',
    MPESA_CONSUMER_SECRET: process.env.MPESA_CONSUMER_SECRET || '',
    MPESA_SHORTCODE: process.env.MPESA_SHORTCODE || '',
    MPESA_PASSKEY: process.env.MPESA_PASSKEY || '',

    // ---- Receipt signed URLs ------------------------------------
    RECEIPT_SIGNED_URL_SECRET:
      process.env.RECEIPT_SIGNED_URL_SECRET || process.env.SESSION_SECRET,
    RECEIPT_SIGNED_URL_EXPIRES_MINUTES: parseInt(
      process.env.RECEIPT_SIGNED_URL_EXPIRES_MINUTES,
      10
    ),

    isProd,
    isDev: !isProd,
    isHosted,
  };

  if (isProd && env.RECEIPT_SIGNED_URL_SECRET === env.SESSION_SECRET) {
    warnings.push('RECEIPT_SIGNED_URL_SECRET is falling back to SESSION_SECRET. Set it explicitly in production.');
  }

  for (const w of warnings) {
    console.warn(`[env] WARNING: ${w}`);
  }

  return Object.freeze(env);
}

module.exports = loadEnv();

// =============================================================
// END OF FILE: backend/src/config/env.js
// PROJECT: Rotavo Motors
// =============================================================