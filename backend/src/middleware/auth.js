// =============================================================
// FILE: backend/src/middleware/auth.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Verifies the short-lived access token (rm_access cookie) on
//   every request and applies role-based access control.
//
//   attachUser      reads the cookie, verifies signature, issuer,
//                   audience and expiry, loads the user, and rejects
//                   the token when the account is suspended or the
//                   user's tokenVersion has moved on (password change,
//                   "sign out everywhere", admin action). Sets
//                   req.user and req.auth = { sid, mfa }.
//   requireAuth     401 when nobody is signed in.
//   requireRole     403 when the role is wrong. Admins must also have
//                   passed two-factor verification when
//                   ADMIN_REQUIRE_MFA is on (default in production).
//   requireVerifiedEmail
//                   Optional gate (REQUIRE_VERIFIED_EMAIL=true).
//
//   Ownership checks (is this YOUR listing?) live in controllers.
// =============================================================

'use strict';

const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const User = require('../models/User');
const { verifyAccessToken } = require('../services/tokenService');

const COOKIE_NAME = 'rm_access';

/**
 * Attaches req.user when a valid token is present. Does NOT reject
 * anonymous requests; that is requireAuth's job.
 */
async function attachUser(req, res, next) {
  try {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (!token || typeof token !== 'string') return next();

    const payload = verifyAccessToken(token);

    const user = await User.findById(payload.sub).lean();
    if (!user || user.status !== 'active') return next();

    // A bumped tokenVersion invalidates every token issued before it.
    if ((user.tokenVersion || 0) !== (payload.tv || 0)) return next();

    req.user = user;
    req.userId = user._id;
    req.auth = { sid: payload.sid || '', mfa: !!payload.mfa };
    return next();
  } catch {
    // Invalid or expired token: treat as anonymous.
    return next();
  }
}

function requireAuth(req, res, next) {
  if (!req.user) return next(ApiError.unauthorized('Authentication required'));
  return next();
}

/**
 * @param {...string} roles allowed roles
 */
function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user) return next(ApiError.unauthorized('Authentication required'));
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('Insufficient permissions'));
    }

    // Administrators must have completed two-factor verification.
    if (req.user.role === 'admin' && env.ADMIN_REQUIRE_MFA && !(req.auth && req.auth.mfa)) {
      return next(
        ApiError.forbidden('Two-factor authentication is required for administrators').withCode('MFA_REQUIRED')
      );
    }
    return next();
  };
}

function requireVerifiedEmail(req, res, next) {
  if (!req.user) return next(ApiError.unauthorized('Authentication required'));
  if (env.REQUIRE_VERIFIED_EMAIL && !req.user.emailVerifiedAt) {
    return next(ApiError.forbidden('Please verify your email address first').withCode('EMAIL_NOT_VERIFIED'));
  }
  return next();
}

module.exports = {
  COOKIE_NAME,
  attachUser,
  requireAuth,
  requireRole,
  requireVerifiedEmail,
};

// =============================================================
// END OF FILE: backend/src/middleware/auth.js
// =============================================================
