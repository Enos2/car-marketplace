// =============================================================
// FILE: backend/src/utils/logger.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Minimal structured logger. Swap for pino/winston later.
//   Never logs secrets. Hides every field whose name contains a
//   sensitive word (password, token, secret, cookie, key names...)
//   and blanks passwords inside connection strings and bearer tokens
//   found in text, including the message itself.
// =============================================================

'use strict';

// A field is hidden when its NAME contains one of these words (any capitals),
// so passwordHash, newPassword, refreshToken, S3_SECRET_KEY, apiKey, MPESA_PASSKEY,
// csrfToken, Set-Cookie and similar are all covered, not just a short fixed list.
const REDACT_WORDS = [
  'password', 'passwd', 'passkey', 'secret', 'token', 'authorization', 'cookie',
  'apikey', 'api_key', 'privatekey', 'private_key', 'credential', 'signature',
  'mongodb_uri', 'smtp_pass', 'otp', 'backupcode', 'mfacode', 'csrf', 'session',
];
// Exact names (a bare word such as "key" or "code" would hide useful, harmless details).
const REDACT_EXACT = new Set(['pass', 'pwd', 'mfa']);

// Text that carries a secret inside it: connection strings with a password, bearer tokens.
const SECRET_TEXT = [
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, '$1[REDACTED]@'],
  [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [REDACTED]'],
];

function isSecretKey(key) {
  const k = String(key).toLowerCase();
  return REDACT_EXACT.has(k) || REDACT_WORDS.some((w) => k.includes(w));
}

function redactText(text) {
  let out = text;
  for (const [re, to] of SECRET_TEXT) out = out.replace(re, to);
  return out;
}

function redact(value, depth = 0) {
  if (typeof value === 'string') return redactText(value);
  if (!value || typeof value !== 'object') return value;
  if (depth > 6) return '[TOO DEEP]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value instanceof Error) return { name: value.name, message: redactText(String(value.message)) };

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = isSecretKey(k) ? '[REDACTED]' : redact(v, depth + 1);
  }
  return out;
}

function emit(level, message, meta) {
  const line = {
    ts: new Date().toISOString(),
    level,
    message: redactText(String(message)),
    ...(meta ? { meta: redact(meta) } : {}),
  };
  const out = level === 'error' || level === 'warn' ? console.error : console.log;
  out(JSON.stringify(line));
}

module.exports = {
  _redact: redact,
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
};

// =============================================================
// END OF FILE: backend/src/utils/logger.js
// PROJECT: Rotavo Motors
// =============================================================