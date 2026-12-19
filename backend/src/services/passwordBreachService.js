// =============================================================
// FILE: backend/src/services/passwordBreachService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Refuses a new password that is known from public data breaches
//   (the "Have I Been Pwned" range service). It is used when someone
//   registers, changes their password or resets it.
//
//   Privacy: the password never leaves the server and is never sent.
//   Only the FIRST 5 CHARACTERS of its SHA-1 fingerprint are sent
//   (k-anonymity); the service answers with hundreds of possible
//   endings and the match is checked here. "Add-Padding" hides how
//   many endings there really are.
//
//   Safety rules:
//     - Fail open: if the service is slow (2 seconds), down, or
//       answers something odd, the password is accepted. A third party
//       outage must never stop people signing up or recovering accounts.
//     - Switched on in production, off elsewhere (so development and
//       tests never call the internet). PASSWORD_BREACH_CHECK=false
//       turns it off, =true turns it on.
//     - Nothing is logged except that the check was unavailable.
// =============================================================

'use strict';

const crypto = require('crypto');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

const RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 2000;

/** SHA-1 of the password, upper-case hex. */
function fingerprint(password) {
  return crypto.createHash('sha1').update(String(password), 'utf8').digest('hex').toUpperCase();
}

/**
 * How many times has this password appeared in known breaches?
 * @param {string} password
 * @param {{ fetchImpl?: Function, timeoutMs?: number }} [opts] test seams
 * @returns {Promise<{ count: number, unknown: boolean }>} unknown = the service could not be asked
 */
async function breachCount(password, opts = {}) {
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { count: 0, unknown: true };
  const hash = fingerprint(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || TIMEOUT_MS);
  try {
    const res = await fetchImpl(RANGE_URL + prefix, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'RotavoMotors-password-check' },
      signal: controller.signal,
    });
    if (!res || !res.ok) return { count: 0, unknown: true };
    const body = await res.text();
    if (typeof body !== 'string') return { count: 0, unknown: true };
    for (const line of body.split(/\r?\n/)) {
      const [tail, n] = line.trim().split(':');
      if (tail && tail.toUpperCase() === suffix) {
        const count = parseInt(n, 10);
        return { count: Number.isFinite(count) ? count : 0, unknown: false };
      }
    }
    return { count: 0, unknown: false };
  } catch {
    return { count: 0, unknown: true };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Throw a 400 when the password is known from breaches. Does nothing when switched off
 * or when the service cannot be reached.
 * @param {string} password
 * @param {{ enabled?: boolean, fetchImpl?: Function, timeoutMs?: number }} [opts] test seams
 */
async function assertNotBreached(password, opts = {}) {
  const enabled = opts.enabled !== undefined ? opts.enabled : require('../config/env').PASSWORD_BREACH_CHECK;
  if (!enabled || typeof password !== 'string' || password === '') return;
  const { count, unknown } = await breachCount(password, opts);
  if (unknown) {
    logger.warn('Password breach check unavailable; the password was accepted');
    return;
  }
  if (count > 0) {
    throw ApiError.badRequest(
      'This password has appeared in a public data breach, so it is not safe to use. Please choose a different one.'
    ).withCode('PASSWORD_BREACHED');
  }
}

module.exports = { assertNotBreached, breachCount, _internal: { fingerprint, RANGE_URL, TIMEOUT_MS } };

// =============================================================
// END OF FILE: backend/src/services/passwordBreachService.js
// PROJECT: Rotavo Motors
// =============================================================