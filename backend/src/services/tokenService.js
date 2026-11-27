// =============================================================
// FILE: backend/src/services/tokenService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Issue and verify short-lived JWTs.
//     - Access token: identifies the user for ~15 minutes. Carries
//       the user's tokenVersion (so a password change or "sign out
//       everywhere" kills it immediately), the session id, and
//       whether the session passed two-factor verification.
//     - MFA challenge token: a 5-minute token that only proves the
//       password step succeeded. It cannot be used as an access
//       token (different audience and purpose).
//   Refresh tokens are opaque random values handled by
//   sessionService, not JWTs.
// =============================================================

'use strict';

const jwt = require('jsonwebtoken');
const env = require('../config/env');

const ISSUER = 'rotavo-motors';
const ACCESS_AUDIENCE = 'rotavo-web';
const MFA_AUDIENCE = 'rotavo-mfa';
const ALGORITHM = 'HS256';

/**
 * Sign an access token for a user.
 * @param {{ _id: any, role: string, tokenVersion?: number }} user
 * @param {{ mfa?: boolean, sid?: string }} [claims]
 * @returns {string} JWT
 */
function signAccessToken(user, { mfa = false, sid = '' } = {}) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      tv: user.tokenVersion || 0,
      mfa: !!mfa,
      sid,
    },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: env.JWT_ACCESS_EXPIRES,
      issuer: ISSUER,
      audience: ACCESS_AUDIENCE,
      algorithm: ALGORITHM,
    }
  );
}

/**
 * Verify an access token. Throws on invalid/expired.
 * @param {string} token
 * @returns {object} payload
 */
function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: ISSUER,
    audience: ACCESS_AUDIENCE,
    algorithms: [ALGORITHM],
  });
}

/** Short-lived token proving the password step passed; exchanged for a session after the 2FA code. */
function signMfaChallengeToken(user) {
  return jwt.sign(
    { sub: String(user._id), purpose: 'mfa' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '5m', issuer: ISSUER, audience: MFA_AUDIENCE, algorithm: ALGORITHM }
  );
}

function verifyMfaChallengeToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: ISSUER,
    audience: MFA_AUDIENCE,
    algorithms: [ALGORITHM],
  });
  if (payload.purpose !== 'mfa') throw new Error('Wrong token purpose');
  return payload;
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  signMfaChallengeToken,
  verifyMfaChallengeToken,
};

// =============================================================
// END OF FILE: backend/src/services/tokenService.js
// =============================================================
