// =============================================================
// FILE: backend/src/services/unsubscribeToken.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The one-click "stop these emails" link in the weekly digest emails.
//
//   signUnsubscribeToken(userId)   a signed token: <user id>.<expiry>.<signature>.
//                                  The signature is an HMAC with a key derived
//                                  from SESSION_SECRET for this one purpose, so
//                                  it cannot be used for anything else and
//                                  nobody can make a link for another person.
//   verifyUnsubscribeToken(token)  { ok: true, userId } or { ok: false }.
//                                  The reason is deliberately not given.
//
//   A link lasts 60 days (a digest is sent every week). It can only do one
//   thing: switch OFF email alerts for that one account. It never signs
//   anyone in and never reveals anything about the account. Pure apart from
//   reading the secret; the secret and clock can be passed in for tests.
// =============================================================

'use strict';

const { hmacHex, safeEqual, deriveKey } = require('../utils/crypto');

const LIFETIME_DAYS = 60;
const LABEL = 'rotavo:unsubscribe:v1';

function keyFor(secret) {
  // eslint-disable-next-line global-require
  const master = secret || require('../config/env').SESSION_SECRET;
  return deriveKey(master, LABEL).toString('hex');
}

function signUnsubscribeToken(userId, { secret, now = new Date() } = {}) {
  const id = String(userId || '');
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('signUnsubscribeToken: a valid user id is required');
  const exp = Math.floor(now.getTime() / 1000) + LIFETIME_DAYS * 86400;
  const body = `${id}.${exp}`;
  return `${body}.${hmacHex(keyFor(secret), body)}`;
}

function verifyUnsubscribeToken(token, { secret, now = new Date() } = {}) {
  if (typeof token !== 'string' || token.length > 200) return { ok: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false };
  const [id, expStr, sig] = parts;
  if (!/^[a-f0-9]{24}$/i.test(id) || !/^\d{1,12}$/.test(expStr)) return { ok: false };
  if (!safeEqual(hmacHex(keyFor(secret), `${id}.${expStr}`), sig)) return { ok: false };
  if (Math.floor(now.getTime() / 1000) > Number(expStr)) return { ok: false };
  return { ok: true, userId: id };
}

module.exports = { signUnsubscribeToken, verifyUnsubscribeToken, LIFETIME_DAYS };

// =============================================================
// END OF FILE: backend/src/services/unsubscribeToken.js
// PROJECT: Rotavo Motors
// =============================================================