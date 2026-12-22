// =============================================================
// FILE: backend/src/services/sessionService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Session lifecycle for the cookie-based login.
//
//   Cookies set on sign-in:
//     rm_access   short-lived JWT, sent on every request
//     rm_refresh  opaque random token, sent only to /api/auth
//     rm_csrf     HMAC of the CSRF token (see middleware/csrf.js)
//
//   Refresh tokens rotate on every use. The server stores only
//   hashes, keeps tokens in "families" (one per device session),
//   and treats re-use of an already-rotated token as theft: the
//   whole family is revoked and the event is audited.
//
//   Also provides: list sessions, revoke one, revoke all, clear
//   cookies, and a per-user cap on concurrent sessions.
//
//   New-device alert: when a NEW sign-in (not a refresh) comes from a
//   browser and operating system the account has not used in 90 days, the
//   owner is told by email and in the app (services/signInAlertService.js).
//   Replay alert: when a rotated token is replayed and the session is ended,
//   the owner is told the same way, once per session (a second replay finds
//   nothing left to end, so it sends nothing).
// =============================================================

'use strict';

const crypto = require('crypto');
const mongoose = require('mongoose');
const env = require('../config/env');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { randomToken, sha256Hex } = require('../utils/crypto');
const { signAccessToken } = require('./tokenService');
const { issueCsrfToken, clearCsrfCookie } = require('../middleware/csrf');
const signInAlert = require('./signInAlertService');
const { buttonEmail } = require('./emailService');
const { notify } = require('./notificationService');

const ACCESS_COOKIE = 'rm_access';
const REFRESH_COOKIE = 'rm_refresh';
const LEGACY_ACCESS_COOKIE = 'cm_access'; // cookie name used before the Rotavo Motors rename

// Two browser tabs can legitimately refresh at the same moment. A
// just-rotated token used again inside this window is a race, not theft.
const ROTATION_GRACE_MS = 10_000;

// ---------- cookies -------------------------------------------
function baseCookie() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    domain: env.COOKIE_DOMAIN,
  };
}

function setAccessCookie(res, token) {
  res.cookie(ACCESS_COOKIE, token, { ...baseCookie(), path: '/', maxAge: env.ACCESS_TOKEN_MS });
}

function setRefreshCookie(res, raw) {
  res.cookie(REFRESH_COOKIE, raw, {
    ...baseCookie(),
    path: env.REFRESH_COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_MS,
  });
}

function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, { ...baseCookie(), path: '/' });
  res.clearCookie(LEGACY_ACCESS_COOKIE, { ...baseCookie(), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseCookie(), path: env.REFRESH_COOKIE_PATH });
  clearCsrfCookie(res);
}

// ---------- helpers -------------------------------------------
function toObjectId(id) {
  return new mongoose.Types.ObjectId(String(id));
}

/** Coarse, human-readable device label from a User-Agent string. */
function describeDevice(userAgent = '') {
  return signInAlert.deviceLabel(userAgent);
}

async function createRefreshRecord({ user, family, mfa, req, sessionStartedAt }) {
  const raw = randomToken(48);
  const doc = await RefreshToken.create({
    user: user._id,
    family,
    tokenHash: sha256Hex(raw),
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_MS),
    mfa: !!mfa,
    sessionStartedAt: sessionStartedAt || new Date(),
    ip: req.ip || '',
    userAgent: (req.get('user-agent') || '').slice(0, 300),
  });
  return { raw, doc };
}

async function enforceSessionLimit(userId, keepFamily) {
  const active = await RefreshToken.aggregate([
    { $match: { user: toObjectId(userId), revokedAt: null, expiresAt: { $gt: new Date() } } },
    { $group: { _id: '$family', started: { $min: '$sessionStartedAt' } } },
    { $sort: { started: 1 } },
  ]);
  const excess = active.length - env.MAX_SESSIONS_PER_USER;
  if (excess <= 0) return;

  const oldest = active
    .filter((a) => a._id !== keepFamily)
    .slice(0, excess)
    .map((a) => a._id);
  if (oldest.length === 0) return;

  await RefreshToken.updateMany(
    { family: { $in: oldest }, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: 'session-limit' } }
  );
}

// ---------- issue ---------------------------------------------
/**
 * Start a new session (or re-issue cookies for an existing family).
 * @returns {{ family: string, csrfToken: string, newDevice: boolean }}
 */
async function issueSession({ req, res, user, mfa = false, family }) {
  const fam = family || crypto.randomUUID();
  const userAgent = (req.get('user-agent') || '').slice(0, 300);

  // Look at the history BEFORE this session is stored, or it would match itself.
  const newDevice = family
    ? false
    : await signInAlert.detectNewDevice({ RefreshToken, userId: user._id, userAgent });

  const { raw } = await createRefreshRecord({ user, family: fam, mfa, req });

  setRefreshCookie(res, raw);
  setAccessCookie(res, signAccessToken(user, { mfa, sid: fam }));
  const csrfToken = issueCsrfToken(res);

  if (!family) await enforceSessionLimit(user._id, fam);
  if (newDevice) {
    signInAlert.sendAlert({ user, userAgent, ip: req.ip || '', sendEmail: buttonEmail, notify, appName: env.APP_NAME });
  }
  return { family: fam, csrfToken, newDevice };
}

/** Re-sign the access cookie for the current session (for example after enabling 2FA). */
function reissueAccessCookie(res, user, { mfa, sid }) {
  setAccessCookie(res, signAccessToken(user, { mfa, sid }));
}

// ---------- rotate --------------------------------------------
async function revokeFamily(family, reason) {
  const result = await RefreshToken.updateMany(
    { family, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
  return (result && (result.modifiedCount || result.nModified)) || 0;
}

/** Tell the owner about a replayed token. Never throws and never delays the answer. */

async function alertReuse(req, userId) {
  try {
    const user = await User.findById(userId).select('email name language');
    if (!user) return;
    signInAlert.sendReuseAlert({
      user,
      userAgent: (req.get('user-agent') || '').slice(0, 300),
      ip: req.ip || '',
      sendEmail: buttonEmail,
      notify,
      appName: env.APP_NAME,
    });
  } catch (err) {
    logger.warn('Reuse alert failed', { reason: err && err.message });
  }
}

/**
 * Exchange the refresh cookie for a new access + refresh pair.
 * @returns {{ user: object, family: string, csrfToken: string }}
 */
async function rotateSession({ req, res }) {
  const raw = req.cookies && req.cookies[REFRESH_COOKIE];
  if (!raw || typeof raw !== 'string') {
    throw ApiError.unauthorized('No active session').withCode('NO_SESSION');
  }

  const hash = sha256Hex(raw);
  const now = new Date();

  // Atomic: only one concurrent request can claim a live token.
  const old = await RefreshToken.findOneAndUpdate(
    { tokenHash: hash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now, revokedReason: 'rotated', lastUsedAt: now } },
    { new: false }
  );

  if (!old) {
    const seen = await RefreshToken.findOne({ tokenHash: hash }).lean();

    if (seen && seen.revokedReason === 'rotated' && seen.revokedAt) {
      if (now.getTime() - new Date(seen.revokedAt).getTime() > ROTATION_GRACE_MS) {
        // A token that was already rotated is being replayed: assume theft.
        const ended = await revokeFamily(seen.family, 'reuse-detected');
        await AuditLog.create({
          actor: seen.user,
          action: 'auth.refresh.reuse_detected',
          targetType: 'user',
          targetId: seen.user,
          ip: req.ip || '',
          userAgent: (req.get('user-agent') || '').slice(0, 300),
          metadata: { family: seen.family },
        });
        logger.warn('Refresh token reuse detected; session family revoked', {
          user: String(seen.user),
        });
        if (ended > 0) await alertReuse(req, seen.user);
        clearAuthCookies(res);
        throw ApiError.unauthorized('Your session ended for security reasons. Please sign in again.')
          .withCode('SESSION_REVOKED');
      }
      throw ApiError.unauthorized('Session refresh in progress').withCode('REFRESH_RACE');
    }

    clearAuthCookies(res);
    throw ApiError.unauthorized('Session expired. Please sign in again.').withCode('SESSION_EXPIRED');
  }

  const user = await User.findById(old.user);
  if (!user || user.status !== 'active') {
    await revokeFamily(old.family, 'admin');
    clearAuthCookies(res);
    throw ApiError.unauthorized('Account unavailable').withCode('SESSION_EXPIRED');
  }

  const { raw: newRaw, doc } = await createRefreshRecord({
    user,
    family: old.family,
    mfa: old.mfa,
    req,
    sessionStartedAt: old.sessionStartedAt,
  });
  await RefreshToken.updateOne({ _id: old._id }, { $set: { replacedBy: doc._id } });

  setRefreshCookie(res, newRaw);
  setAccessCookie(res, signAccessToken(user, { mfa: old.mfa, sid: old.family }));
  const csrfToken = issueCsrfToken(res);

  return { user, family: old.family, csrfToken };
}

// ---------- revoke --------------------------------------------
/** Revoke the session identified by the refresh cookie (sign out). */
async function revokeCurrentSession(req) {
  const raw = req.cookies && req.cookies[REFRESH_COOKIE];
  if (!raw || typeof raw !== 'string') return null;
  const doc = await RefreshToken.findOne({ tokenHash: sha256Hex(raw) }).lean();
  if (!doc) return null;
  await revokeFamily(doc.family, 'logout');
  return doc;
}

async function revokeAllForUser(userId, reason = 'password-change', exceptFamily = null) {
  const filter = { user: userId, revokedAt: null };
  if (exceptFamily) filter.family = { $ne: exceptFamily };
  await RefreshToken.updateMany(filter, { $set: { revokedAt: new Date(), revokedReason: reason } });
}

async function revokeSessionById(userId, family) {
  const res = await RefreshToken.updateMany(
    { user: userId, family, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: 'user-revoked' } }
  );
  return res.modifiedCount > 0;
}

/** Mark the current session as having passed two-factor verification. */
async function markSessionMfa(userId, family) {
  await RefreshToken.updateMany({ user: userId, family, revokedAt: null }, { $set: { mfa: true } });
}

// ---------- list ----------------------------------------------
async function listSessions(userId, currentFamily) {
  const docs = await RefreshToken.find({
    user: userId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .sort({ lastUsedAt: -1 })
    .lean();

  return docs.map((d) => ({
    id: d.family,
    device: describeDevice(d.userAgent),
    ip: d.ip,
    startedAt: d.sessionStartedAt,
    lastUsedAt: d.lastUsedAt,
    mfa: !!d.mfa,
    current: d.family === currentFamily,
  }));
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  issueSession,
  reissueAccessCookie,
  rotateSession,
  revokeCurrentSession,
  revokeAllForUser,
  revokeSessionById,
  markSessionMfa,
  listSessions,
  clearAuthCookies,
  describeDevice,
};

// =============================================================
// END OF FILE: backend/src/services/sessionService.js
// PROJECT: Rotavo Motors
// =============================================================