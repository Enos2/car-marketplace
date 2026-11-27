// =============================================================
// FILE: backend/src/middleware/csrf.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Cross-site request forgery protection for the cookie-based
//   session. Two independent layers on every state-changing request
//   (POST, PUT, PATCH, DELETE):
//
//   1. Origin check: the browser's Origin (or Referer) header must
//      be one of the configured CLIENT_URL origins.
//   2. Signed double-submit token: the client sends the token in the
//      X-CSRF-Token header; the server compares its HMAC with the
//      HttpOnly rm_csrf cookie. The token itself is returned in the
//      JSON body of GET /api/auth/csrf, which a forged cross-site
//      page cannot read. This works even when the frontend and API
//      are on different sites, where JavaScript cannot read the
//      API's cookies.
// =============================================================

'use strict';

const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { randomToken, hmacHex, safeEqual } = require('../utils/crypto');

const CSRF_COOKIE = 'rm_csrf';
const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function cookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    domain: env.COOKIE_DOMAIN,
    path: '/',
    maxAge: env.REFRESH_TOKEN_MS,
  };
}

/** Create a fresh token, set its cookie, and return the token for the response body. */
function issueCsrfToken(res) {
  const token = randomToken(32);
  res.cookie(CSRF_COOKIE, hmacHex(env.CSRF_SECRET, token), cookieOptions());
  return token;
}

function clearCsrfCookie(res) {
  const { maxAge, ...opts } = cookieOptions(); // eslint-disable-line no-unused-vars
  res.clearCookie(CSRF_COOKIE, opts);
}

function hasValidToken(req) {
  const header = req.get(CSRF_HEADER);
  const cookie = req.cookies && req.cookies[CSRF_COOKIE];
  if (!header || !cookie) return false;
  return safeEqual(hmacHex(env.CSRF_SECRET, header), cookie);
}

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Returns true when the request's origin is acceptable.
 * A request with neither Origin nor Referer comes from a non-browser
 * client; in production we only accept that when no session cookie is
 * attached (so there is no ambient authority to abuse).
 */
function hasAllowedOrigin(req) {
  const origin = req.get('origin');
  if (origin) return env.CLIENT_ORIGINS.includes(origin);

  const referer = req.get('referer');
  if (referer) {
    const refOrigin = originOf(referer);
    return !!refOrigin && env.CLIENT_ORIGINS.includes(refOrigin);
  }

  if (!env.isProd) return true;
  const cookies = req.cookies || {};
  return !cookies.rm_access && !cookies.rm_refresh;
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  if (!hasAllowedOrigin(req)) {
    return next(ApiError.forbidden('Request origin not allowed').withCode('ORIGIN_NOT_ALLOWED'));
  }
  if (!hasValidToken(req)) {
    return next(ApiError.forbidden('Invalid or missing CSRF token').withCode('CSRF_INVALID'));
  }
  next();
}

module.exports = {
  CSRF_COOKIE,
  CSRF_HEADER,
  issueCsrfToken,
  clearCsrfCookie,
  csrfProtection,
  hasAllowedOrigin,
  hasValidToken,
};

// =============================================================
// END OF FILE: backend/src/middleware/csrf.js
// =============================================================
