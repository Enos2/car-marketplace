// =============================================================
// FILE: backend/src/services/emailChange.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Small pure helpers for changing the email address of an account.
//
//   maskEmail     "amina.w@example.com" -> "a***@example.com". The owner's
//                 OLD mailbox is told about the new address this way, so a
//                 notice never spells out a full address to anyone who
//                 might be reading over a shoulder or a forwarded copy.
//   looksLikeEmail  a cheap shape check for the address stored inside a
//                 link token (the address was already validated when the
//                 link was made; this guards against a damaged record).
//
//   TTL_MINUTES is how long the confirmation link works.
// =============================================================

'use strict';

const TTL_MINUTES = 60;

function maskEmail(address) {
  const value = String(address || '');
  const at = value.lastIndexOf('@');
  if (at < 1) return '***';
  const first = Array.from(value.slice(0, at))[0];
  return `${first}***${value.slice(at)}`;
}

function looksLikeEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

module.exports = { maskEmail, looksLikeEmail, TTL_MINUTES };

// =============================================================
// END OF FILE: backend/src/services/emailChange.js
// PROJECT: Rotavo Motors
// =============================================================