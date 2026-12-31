// =============================================================
// FILE: backend/src/controllers/authController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Every authentication flow for Rotavo Motors:
//
//     register, login (with account lockout and a generic error so
//     accounts cannot be enumerated), second-factor login, refresh
//     (rotating refresh tokens), logout, logout everywhere, CSRF
//     token, current user, session list/revoke, change password,
//     forgot/reset password, email verification, and two-factor
//     (TOTP) setup, enable, disable and backup codes.
//
//   Security properties:
//     - Passwords are bcrypt-hashed in the User model; they are
//       never logged or returned.
//     - Failed logins and failed second-factor codes share one
//       lockout counter (5 failures -> 15 minute lock).
//     - Unknown emails still burn bcrypt time (no timing oracle).
//     - TOTP codes cannot be replayed (last used time-step is
//       stored atomically); backup codes are single-use.
//     - Password change/reset bumps tokenVersion and revokes every
//       refresh token, which ends all other sessions immediately.
//     - Security events are written to the append-only audit log.
//     - Sign-in and reset attempts for unknown addresses are recorded too
//       (no email, no account), so guessing against them stays visible, and
//       so are sign-ups refused because the address is taken.
//     - Emails that carry a link (confirm your email, reset your password) and
//       the security alerts are written in the account's language (English or
//       Kiswahili); sign-up and "forgot password" accept an optional language.
//     - Changing the email address needs the password (and a two-factor session),
//       a one-time link sent to the NEW address, and warns the OLD address both
//       when it is requested and when it is done; every session ends when it is done.
//     - A new password that appears in public data breaches is refused at
//       sign-up, change and reset (services/passwordBreachService.js; only
//       a 5-character fingerprint prefix is sent, and it fails open).
// =============================================================

'use strict';

const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const AuditLog = require('../models/AuditLog');
const OneTimeToken = require('../models/OneTimeToken');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const env = require('../config/env');
const { encryptString, decryptString } = require('../utils/crypto');
const { signMfaChallengeToken, verifyMfaChallengeToken } = require('../services/tokenService');
const sessions = require('../services/sessionService');
const totp = require('../services/totpService');
const { createToken, consumeToken } = require('../services/oneTimeTokenService');
const { buttonEmail } = require('../services/emailService');
const { assertNotBreached } = require('../services/passwordBreachService');
const { messagesFor } = require('../services/securityMessages');
const { languageOf, normaliseLanguage, isSupported } = require('../services/languagePrefs');
const { maskEmail, looksLikeEmail, TTL_MINUTES: EMAIL_CHANGE_TTL } = require('../services/emailChange');
const { notify } = require('../services/notificationService');
const { issueCsrfToken } = require('../middleware/csrf');

const VALIDATE_MODIFIED = { validateModifiedOnly: true };

// ---------- helpers -------------------------------------------
async function audit(req, actor, action, targetId, metadata = {}) {
  try {
    await AuditLog.create({
      actor: actor || null,
      action,
      targetType: 'user',
      targetId: targetId || actor || null,
      metadata,
      ip: req.ip || '',
      userAgent: (req.get('user-agent') || '').slice(0, 300),
    });
  } catch (err) {
    logger.error('Audit log write failed', { action, reason: err.message });
  }
}

/** The only user fields the browser is allowed to see. */
function publicUser(u) {
  const o = typeof u.toJSON === 'function' ? u.toJSON() : { ...u };
  return {
    _id: o._id,
    name: o.name,
    email: o.email,
    phone: o.phone,
    role: o.role,
    verificationStatus: o.verificationStatus,
    status: o.status,
    contactPreferences: o.contactPreferences,
    emailVerifiedAt: o.emailVerifiedAt || null,
    lastLoginAt: o.lastLoginAt || null,
    createdAt: o.createdAt,
    mfa: { enabled: !!(o.mfa && o.mfa.enabled) },
  };
}

/** Send an email without making the caller wait or fail. */
function sendInBackground(params) {
  buttonEmail(params).catch((err) => {
    logger.warn('Background email failed', { reason: err && err.message });
  });
}

/** The confirm-your-email message, in the language saved on the account. */
function sendVerificationEmail(user, rawToken) {
  const url = `${env.APP_URL}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const m = messagesFor(languageOf(user)).links.verify;
  const args = { appName: env.APP_NAME, name: user.name };
  sendInBackground({
    to: user.email,
    subject: m.subject(args),
    heading: m.heading,
    paragraphs: m.paragraphs(args),
    ctaLabel: m.ctaLabel,
    ctaUrl: url,
    footnote: m.footnote,
  });
}

/**
 * Tell the owner about a security event, in the language saved on the account.
 * `to` overrides the address (used to warn the OLD mailbox after an address change).
 */
function sendSecurityAlert(user, kind, args = {}, to = user.email) {
  const language = languageOf(user);
  const m = messagesFor(language);
  const alert = m.alerts[kind];
  const heading = alert.heading;
  const detail = alert.detail(args);
  sendInBackground({
    to,
    subject: m.subject(env.APP_NAME),
    heading,
    paragraphs: [detail, m.generalAdvice],
  });
  notify(user._id, { type: 'security.alert', title: heading, body: detail, link: '/account/security' });
}

async function loadWithPassword(userId) {
  return User.findById(userId).select('+passwordHash');
}

async function loadWithMfaSecrets(userId) {
  return User.findById(userId).select(
    '+passwordHash +mfa.secretEnc +mfa.pendingSecretEnc +mfa.backupCodeHashes'
  );
}

async function registerFailure(user) {
  user.registerFailedLogin();
  await user.save(VALIDATE_MODIFIED);
  alertIfJustLocked(user);
}

/**
 * Tell the owner once when repeated wrong guesses lock the account.
 * The counter keeps rising while locked and only a good sign-in resets it,
 * so this fires exactly once per streak: an attacker cannot use it to flood
 * the owner's inbox. The wrong-guess response itself is unchanged.
 */
function alertIfJustLocked(user) {
  if (user.failedLoginAttempts === 5 && user.isLocked()) {
    sendSecurityAlert(user, 'lockout');
  }
}

async function bumpTokenVersion(userId) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  return User.findById(userId);
}

/**
 * Verify a 6-digit authenticator code or a backup code.
 * Authenticator codes can be used once (replay-protected); a
 * backup code is consumed when it matches.
 * @returns {Promise<'totp'|'backup'|null>}
 */
async function verifySecondFactor(user, code) {
  const cleaned = String(code || '').trim();
  const digits = cleaned.replace(/\s/g, '');

  if (/^\d{6}$/.test(digits)) {
    if (!user.mfa || !user.mfa.secretEnc) return null;
    let secret;
    try {
      secret = decryptString(user.mfa.secretEnc, env.MFA_KEY);
    } catch (err) {
      logger.error('Could not decrypt two-factor secret', { user: String(user._id), reason: err.message });
      return null;
    }
    const step = totp.verifyTotp(secret, digits);
    if (step === null) return null;

    // Atomic replay guard: only one request can claim a given time step.
    const claimed = await User.updateOne(
      { _id: user._id, 'mfa.lastUsedStep': { $lt: step } },
      { $set: { 'mfa.lastUsedStep': step } }
    );
    return claimed.modifiedCount === 1 ? 'totp' : null;
  }

  const hashes = (user.mfa && user.mfa.backupCodeHashes) || [];
  const match = totp.matchBackupCode(cleaned, hashes);
  if (!match) return null;

  const consumed = await User.updateOne(
    { _id: user._id, 'mfa.backupCodeHashes': match },
    { $pull: { 'mfa.backupCodeHashes': match } }
  );
  return consumed.modifiedCount === 1 ? 'backup' : null;
}

// ---------- csrf ----------------------------------------------
const csrf = asyncHandler(async (req, res) => {
  res.json({ csrfToken: issueCsrfToken(res) });
});

// ---------- register ------------------------------------------
const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, phone } = req.body;

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    // Recorded without any email, so repeated "is this address registered?" probing shows on the admin security page.
    await audit(req, null, 'auth.register.refused', null, { reason: 'email-taken' });
    throw ApiError.conflict('Email already registered');
  }
  await assertNotBreached(password);

  const user = await User.create({
    name,
    email,
    phone: phone || '',
    role: role === 'seller' ? 'seller' : 'buyer', // admin can never be self-assigned
    language: normaliseLanguage(req.body.language),
    passwordHash: password,
  });

  if (user.role === 'seller') {
    await SellerProfile.create({ user: user._id });
  }

  const { csrfToken } = await sessions.issueSession({ req, res, user, mfa: false });

  try {
    const raw = await createToken(user._id, 'email-verify', 24 * 60, req.ip || '');
    sendVerificationEmail(user, raw);
  } catch (err) {
    logger.warn('Could not create email verification token', { reason: err.message });
  }

  await audit(req, user._id, 'auth.register', user._id, { role: user.role });

  res.status(201).json({ user: publicUser(user), csrfToken });
});

// ---------- login ---------------------------------------------
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    await User.dummyVerify(password);
    // Recorded without any account or email, so the admin security page can still see guessing against addresses that do not exist.
    await audit(req, null, 'auth.login.failed', null, { unknownAccount: true });
    throw ApiError.unauthorized('Invalid credentials');
  }

  // Locked accounts answer exactly like a wrong password.
  if (user.isLocked()) {
    await User.dummyVerify(password);
    await audit(req, user._id, 'auth.login.locked', user._id);
    throw ApiError.unauthorized('Invalid credentials');
  }

  const ok = await user.verifyPassword(password);
  if (!ok) {
    await registerFailure(user);
    await audit(req, user._id, 'auth.login.failed', user._id, {
      failedAttempts: user.failedLoginAttempts,
    });
    throw ApiError.unauthorized('Invalid credentials');
  }

  if (user.status !== 'active') {
    throw ApiError.forbidden('Account suspended');
  }

  // Second factor required: hand back a short-lived challenge, no session yet.
  // The failure counter is deliberately NOT reset here, so a password
  // holder cannot grind through authenticator codes.
  if (user.mfa && user.mfa.enabled) {
    return res.json({
      mfaRequired: true,
      challengeToken: signMfaChallengeToken(user),
    });
  }

  user.lastLoginAt = new Date();
  user.clearFailedLogins();
  await user.save(VALIDATE_MODIFIED);

  const { csrfToken } = await sessions.issueSession({ req, res, user, mfa: false });
  await audit(req, user._id, 'auth.login.success', user._id);

  return res.json({ user: publicUser(user), csrfToken });
});

const loginMfa = asyncHandler(async (req, res) => {
  const { challengeToken, code } = req.body;

  let payload;
  try {
    payload = verifyMfaChallengeToken(challengeToken);
  } catch {
    throw ApiError.unauthorized('Verification expired. Please sign in again.').withCode('MFA_CHALLENGE_EXPIRED');
  }

  const user = await loadWithMfaSecrets(payload.sub);
  if (!user || user.status !== 'active' || !(user.mfa && user.mfa.enabled)) {
    throw ApiError.unauthorized('Invalid verification code');
  }
  if (user.isLocked()) {
    await audit(req, user._id, 'auth.mfa.locked', user._id);
    throw ApiError.unauthorized('Invalid verification code');
  }

  const method = await verifySecondFactor(user, code);
  if (!method) {
    await registerFailure(user);
    await audit(req, user._id, 'auth.mfa.failed', user._id, {
      failedAttempts: user.failedLoginAttempts,
    });
    throw ApiError.unauthorized('Invalid verification code');
  }

  user.lastLoginAt = new Date();
  user.clearFailedLogins();
  await user.save(VALIDATE_MODIFIED);

  const { csrfToken } = await sessions.issueSession({ req, res, user, mfa: true });
  await audit(req, user._id, 'auth.login.success', user._id, { mfa: method });

  if (method === 'backup') {
    const remaining = Math.max(0, ((user.mfa.backupCodeHashes || []).length) - 1);
    sendSecurityAlert(user, 'backupCodeUsed', { remaining });
  }

  res.json({ user: publicUser(user), csrfToken });
});

// ---------- refresh / logout ----------------------------------
const refresh = asyncHandler(async (req, res) => {
  const { user, csrfToken } = await sessions.rotateSession({ req, res });
  res.json({ user: publicUser(user), csrfToken });
});

const logout = asyncHandler(async (req, res) => {
  const doc = await sessions.revokeCurrentSession(req);
  sessions.clearAuthCookies(res);
  if (doc) await audit(req, doc.user, 'auth.logout', doc.user);
  res.json({ ok: true });
});

const logoutAll = asyncHandler(async (req, res) => {
  await sessions.revokeAllForUser(req.userId, 'user-revoked');
  await bumpTokenVersion(req.userId);
  sessions.clearAuthCookies(res);
  await audit(req, req.userId, 'auth.logout.all', req.userId);
  res.json({ ok: true });
});

const me = asyncHandler(async (req, res) => {
  if (!req.user) return res.json({ user: null });

  const mfaEnabled = !!(req.user.mfa && req.user.mfa.enabled);
  res.json({
    user: publicUser(req.user),
    security: {
      mfaVerified: !!(req.auth && req.auth.mfa),
      // true when this admin must enrol in two-factor before using admin pages
      mfaSetupRequired: req.user.role === 'admin' && env.ADMIN_REQUIRE_MFA && !mfaEnabled,
      mfaVerificationRequired: req.user.role === 'admin' && env.ADMIN_REQUIRE_MFA && mfaEnabled && !(req.auth && req.auth.mfa),
      emailVerified: !!req.user.emailVerifiedAt,
    },
  });
});

// ---------- sessions ------------------------------------------
const listMySessions = asyncHandler(async (req, res) => {
  const items = await sessions.listSessions(req.userId, req.auth && req.auth.sid);
  res.json({ data: items });
});

const revokeMySession = asyncHandler(async (req, res) => {
  const ok = await sessions.revokeSessionById(req.userId, req.params.id);
  if (!ok) throw ApiError.notFound('Session not found');
  if (req.auth && req.auth.sid === req.params.id) sessions.clearAuthCookies(res);
  await audit(req, req.userId, 'auth.session.revoked', req.userId, { family: req.params.id });
  res.json({ ok: true });
});

// ---------- password ------------------------------------------
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await loadWithPassword(req.userId);
  if (!user) throw ApiError.unauthorized('Authentication required');

  const ok = await user.verifyPassword(currentPassword);
  if (!ok) {
    await audit(req, user._id, 'auth.password.change.failed', user._id);
    throw ApiError.forbidden('Current password is incorrect').withCode('BAD_PASSWORD');
  }
  if (currentPassword === newPassword) {
    throw ApiError.badRequest('Choose a password you have not used before');
  }
  await assertNotBreached(newPassword);

  user.passwordHash = newPassword; // hashed by the model's save hook
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save(VALIDATE_MODIFIED);

  // End every session, then give this browser a fresh one.
  await sessions.revokeAllForUser(user._id, 'password-change');
  const { csrfToken } = await sessions.issueSession({
    req,
    res,
    user,
    mfa: !!(req.auth && req.auth.mfa),
  });

  await audit(req, user._id, 'auth.password.changed', user._id);
  sendSecurityAlert(user, 'passwordChanged');

  res.json({ ok: true, csrfToken });
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const generic = {
    ok: true,
    message: 'If an account exists for that email, a reset link has been sent.',
  };

  const user = await User.findOne({ email, status: 'active' });
  if (user) {
    const raw = await createToken(user._id, 'password-reset', 30, req.ip || '');
    const url = `${env.APP_URL}/reset-password?token=${encodeURIComponent(raw)}`;
    // The language the person is reading the site in now wins; otherwise the one saved on the account.
    const language = isSupported(req.body.language) ? req.body.language : languageOf(user);
    const m = messagesFor(language).links.reset;
    const args = { appName: env.APP_NAME };
    sendInBackground({
      to: user.email,
      subject: m.subject(args),
      heading: m.heading,
      paragraphs: m.paragraphs(args),
      ctaLabel: m.ctaLabel,
      ctaUrl: url,
      footnote: m.footnote,
    });
    await audit(req, user._id, 'auth.password.reset.requested', user._id);
  } else {
    // Recorded without any account or email, so a flood of reset requests for addresses that do not exist is still counted.
    await audit(req, null, 'auth.password.reset.requested', null, { unknownAccount: true });
  }

  // Same response whether or not the account exists.
  res.json(generic);
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;

  // Check the new password BEFORE the link is used up, so a refused password does not waste the link.
  await assertNotBreached(password);
  const record = await consumeToken(token, 'password-reset');
  if (!record) {
    throw ApiError.badRequest('This reset link is invalid or has expired').withCode('TOKEN_INVALID');
  }

  const user = await loadWithPassword(record.user);
  if (!user || user.status !== 'active') {
    throw ApiError.badRequest('This reset link is invalid or has expired').withCode('TOKEN_INVALID');
  }

  user.passwordHash = password;
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.clearFailedLogins();
  // Receiving the email proves control of the mailbox.
  if (!user.emailVerifiedAt) user.emailVerifiedAt = new Date();
  await user.save(VALIDATE_MODIFIED);

  await sessions.revokeAllForUser(user._id, 'password-change');
  sessions.clearAuthCookies(res);

  await audit(req, user._id, 'auth.password.reset', user._id);
  sendSecurityAlert(user, 'passwordReset');

  res.json({ ok: true });
});

// ---------- change email address ------------------------------
const changeEmailRequest = asyncHandler(async (req, res) => {
  const { password, newEmail } = req.body;

  const user = await loadWithPassword(req.userId);
  if (!user) throw ApiError.unauthorized('Authentication required');

  if (!(await user.verifyPassword(password))) {
    await audit(req, user._id, 'auth.email.change.failed', user._id);
    throw ApiError.forbidden('Password is incorrect').withCode('BAD_PASSWORD');
  }
  if (user.mfa && user.mfa.enabled && !(req.auth && req.auth.mfa)) {
    throw ApiError.forbidden('Two-factor verification is required to change your email address').withCode('MFA_REQUIRED');
  }
  if (newEmail === user.email) {
    throw ApiError.badRequest('That is already your email address');
  }

  // The answer is the same whether or not the new address already has an account,
  // so this cannot be used to find out who is registered.
  const taken = await User.exists({ email: newEmail });
  if (!taken) {
    const raw = await createToken(user._id, 'email-change', EMAIL_CHANGE_TTL, req.ip || '', newEmail);
    const url = `${env.APP_URL}/confirm-email-change?token=${encodeURIComponent(raw)}`;
    const m = messagesFor(languageOf(user)).links.emailChange;
    const args = { appName: env.APP_NAME };
    sendInBackground({
      to: newEmail,
      subject: m.subject(args),
      heading: m.heading,
      paragraphs: m.paragraphs(args),
      ctaLabel: m.ctaLabel,
      ctaUrl: url,
      footnote: m.footnote,
    });
  }

  // The OLD mailbox is always warned, so a hijacked session cannot do this silently.
  sendSecurityAlert(user, 'emailChangeRequested', { maskedEmail: maskEmail(newEmail) });
  await audit(req, user._id, 'auth.email.change.requested', user._id, { to: maskEmail(newEmail) });

  res.json({ ok: true, message: 'If that address can be used, we sent a confirmation link to it.' });
});

const confirmEmailChange = asyncHandler(async (req, res) => {
  const invalid = () => ApiError.badRequest('This link is invalid or has expired').withCode('TOKEN_INVALID');

  const record = await consumeToken(req.body.token, 'email-change');
  if (!record || !looksLikeEmail(record.data)) throw invalid();

  const user = await User.findById(record.user);
  if (!user || user.status !== 'active') throw invalid();

  const newEmail = record.data.toLowerCase();
  const oldEmail = user.email;
  if (newEmail === oldEmail) throw invalid();
  if (await User.exists({ email: newEmail })) throw invalid();

  user.email = newEmail;
  user.emailVerifiedAt = new Date(); // opening the link proves control of the new mailbox
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  try {
    await user.save(VALIDATE_MODIFIED);
  } catch (err) {
    if (err && err.code === 11000) throw invalid(); // someone registered it a moment ago
    throw err;
  }

  // Every sign-in ends, and any password-reset link sent to the old address stops working.
  await sessions.revokeAllForUser(user._id, 'user-revoked');
  await OneTimeToken.updateMany({ user: user._id, purpose: 'password-reset', usedAt: null }, { $set: { usedAt: new Date() } });
  sessions.clearAuthCookies(res);

  await audit(req, user._id, 'auth.email.changed', user._id, { to: maskEmail(newEmail) });
  sendSecurityAlert(user, 'emailChanged', { maskedEmail: maskEmail(newEmail) }, oldEmail);

  res.json({ ok: true });
});

// ---------- email verification --------------------------------
const verifyEmail = asyncHandler(async (req, res) => {
  const record = await consumeToken(req.body.token, 'email-verify');
  if (!record) {
    throw ApiError.badRequest('This verification link is invalid or has expired').withCode('TOKEN_INVALID');
  }
  await User.updateOne(
    { _id: record.user, emailVerifiedAt: null },
    { $set: { emailVerifiedAt: new Date() } }
  );
  await audit(req, record.user, 'auth.email.verified', record.user);
  res.json({ ok: true });
});

const resendVerification = asyncHandler(async (req, res) => {
  if (req.user.emailVerifiedAt) return res.json({ ok: true, alreadyVerified: true });
  const raw = await createToken(req.userId, 'email-verify', 24 * 60, req.ip || '');
  sendVerificationEmail(req.user, raw);
  res.json({ ok: true });
});

// ---------- two-factor (TOTP) ---------------------------------
const mfaSetup = asyncHandler(async (req, res) => {
  const user = await loadWithMfaSecrets(req.userId);
  if (!user) throw ApiError.unauthorized('Authentication required');

  // Re-enter the password so a stolen session cannot enrol an attacker's device.
  if (!(await user.verifyPassword(req.body.password))) {
    throw ApiError.forbidden('Password is incorrect').withCode('BAD_PASSWORD');
  }
  if (user.mfa && user.mfa.enabled) {
    throw ApiError.conflict('Two-factor authentication is already enabled');
  }

  const secret = totp.generateSecret();
  user.mfa.pendingSecretEnc = encryptString(secret, env.MFA_KEY);
  await user.save(VALIDATE_MODIFIED);

  res.json({
    secret,
    otpauthUri: totp.buildOtpauthUri({ secret, account: user.email, issuer: env.APP_NAME }),
  });
});

const mfaEnable = asyncHandler(async (req, res) => {
  const user = await loadWithMfaSecrets(req.userId);
  if (!user) throw ApiError.unauthorized('Authentication required');
  if (user.mfa && user.mfa.enabled) throw ApiError.conflict('Two-factor authentication is already enabled');
  if (!user.mfa || !user.mfa.pendingSecretEnc) {
    throw ApiError.badRequest('Start setup first');
  }

  const secret = decryptString(user.mfa.pendingSecretEnc, env.MFA_KEY);
  const step = totp.verifyTotp(secret, req.body.code);
  if (step === null) throw ApiError.badRequest('That code is not valid. Check your authenticator app and try again.');

  const { plain, hashes } = totp.generateBackupCodes(8);
  const result = await User.updateOne(
    { _id: user._id, 'mfa.enabled': { $ne: true } },
    {
      $set: {
        'mfa.enabled': true,
        'mfa.enabledAt': new Date(),
        'mfa.secretEnc': user.mfa.pendingSecretEnc,
        'mfa.pendingSecretEnc': '',
        'mfa.lastUsedStep': step,
        'mfa.backupCodeHashes': hashes,
      },
    }
  );
  if (result.modifiedCount !== 1) throw ApiError.conflict('Two-factor authentication is already enabled');

  // Sign out every other device; keep this one and mark it verified.
  const fresh = await bumpTokenVersion(user._id);
  await sessions.revokeAllForUser(user._id, 'user-revoked', req.auth && req.auth.sid);
  await sessions.markSessionMfa(user._id, req.auth && req.auth.sid);
  sessions.reissueAccessCookie(res, fresh, { mfa: true, sid: req.auth && req.auth.sid });

  await audit(req, user._id, 'auth.mfa.enabled', user._id);
  sendSecurityAlert(user, 'mfaOn');

  // Backup codes are shown exactly once.
  res.json({ ok: true, backupCodes: plain, user: publicUser(fresh) });
});

const mfaDisable = asyncHandler(async (req, res) => {
  const user = await loadWithMfaSecrets(req.userId);
  if (!user) throw ApiError.unauthorized('Authentication required');
  if (!(user.mfa && user.mfa.enabled)) throw ApiError.badRequest('Two-factor authentication is not enabled');

  if (user.role === 'admin' && env.ADMIN_REQUIRE_MFA) {
    throw ApiError.forbidden('Administrators cannot turn off two-factor authentication');
  }
  if (!(await user.verifyPassword(req.body.password))) {
    throw ApiError.forbidden('Password is incorrect').withCode('BAD_PASSWORD');
  }
  if (!(await verifySecondFactor(user, req.body.code))) {
    throw ApiError.forbidden('Verification code is incorrect').withCode('BAD_CODE');
  }

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        'mfa.enabled': false,
        'mfa.enabledAt': null,
        'mfa.secretEnc': '',
        'mfa.pendingSecretEnc': '',
        'mfa.lastUsedStep': 0,
        'mfa.backupCodeHashes': [],
      },
    }
  );

  const fresh = await bumpTokenVersion(user._id);
  await sessions.revokeAllForUser(user._id, 'user-revoked', req.auth && req.auth.sid);
  sessions.reissueAccessCookie(res, fresh, { mfa: false, sid: req.auth && req.auth.sid });

  await audit(req, user._id, 'auth.mfa.disabled', user._id);
  sendSecurityAlert(user, 'mfaOff');

  res.json({ ok: true, user: publicUser(fresh) });
});

const mfaRegenerateBackupCodes = asyncHandler(async (req, res) => {
  const user = await loadWithMfaSecrets(req.userId);
  if (!user) throw ApiError.unauthorized('Authentication required');
  if (!(user.mfa && user.mfa.enabled)) throw ApiError.badRequest('Two-factor authentication is not enabled');

  if (!(await user.verifyPassword(req.body.password))) {
    throw ApiError.forbidden('Password is incorrect').withCode('BAD_PASSWORD');
  }
  if (!(await verifySecondFactor(user, req.body.code))) {
    throw ApiError.forbidden('Verification code is incorrect').withCode('BAD_CODE');
  }

  const { plain, hashes } = totp.generateBackupCodes(8);
  await User.updateOne({ _id: user._id }, { $set: { 'mfa.backupCodeHashes': hashes } });

  await audit(req, user._id, 'auth.mfa.backup_codes.regenerated', user._id);
  sendSecurityAlert(user, 'codesReplaced');
  res.json({ ok: true, backupCodes: plain });
});

module.exports = {
  _internal: { registerFailure },
  csrf,
  register,
  login,
  loginMfa,
  refresh,
  logout,
  logoutAll,
  me,
  listMySessions,
  revokeMySession,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
  changeEmailRequest,
  confirmEmailChange,
  mfaSetup,
  mfaEnable,
  mfaDisable,
  mfaRegenerateBackupCodes,
};

// =============================================================
// END OF FILE: backend/src/controllers/authController.js
// PROJECT: Rotavo Motors
// =============================================================