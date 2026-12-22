// =============================================================
// FILE: backend/src/routes/authRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Auth routes for Rotavo Motors, mounted at /api/auth.
//   Sensitive endpoints carry their own strict rate limits. CSRF
//   protection for every POST/PATCH/DELETE is applied globally in
//   app.js, so the browser must call GET /api/auth/csrf first.
// =============================================================

'use strict';

const express = require('express');
const c = require('../controllers/authController');
const activity = require('../controllers/accountActivityController');
const checkup = require('../controllers/securityCheckupController');
const v = require('../validators/authValidators');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const {
  authLimiter,
  mfaLimiter,
  passwordResetLimiter,
  refreshLimiter,
  importLimiter,
} = require('../middleware/rateLimiters');

const router = express.Router();

// ----- Public ------------------------------------------------
router.get('/csrf', c.csrf);
router.get('/me', c.me);

router.post('/register', authLimiter, v.registerRules, validate, c.register);
router.post('/login', authLimiter, v.loginRules, validate, c.login);
router.post('/login/mfa', mfaLimiter, v.mfaLoginRules, validate, c.loginMfa);
router.post('/refresh', refreshLimiter, c.refresh);
router.post('/logout', c.logout);

router.post('/forgot-password', passwordResetLimiter, v.forgotPasswordRules, validate, c.forgotPassword);
router.post('/reset-password', passwordResetLimiter, v.resetPasswordRules, validate, c.resetPassword);
router.post('/verify-email', passwordResetLimiter, v.verifyEmailRules, validate, c.verifyEmail);
router.post('/confirm-email-change', passwordResetLimiter, v.confirmEmailChangeRules, validate, c.confirmEmailChange);

// ----- Signed-in ---------------------------------------------
router.post('/logout-all', requireAuth, c.logoutAll);
router.post('/resend-verification', requireAuth, passwordResetLimiter, c.resendVerification);
router.post('/change-email', requireAuth, authLimiter, v.changeEmailRules, validate, c.changeEmailRequest);
router.post('/change-password', requireAuth, authLimiter, v.changePasswordRules, validate, c.changePassword);

router.get('/sessions', requireAuth, c.listMySessions);
router.get('/activity', requireAuth, activity.listMyActivity);
router.get('/activity.csv', requireAuth, importLimiter, activity.exportMyActivity);
router.get('/checkup', requireAuth, checkup.getMyCheckup);
router.delete('/sessions/:id', requireAuth, v.sessionIdRule, validate, c.revokeMySession);

router.post('/mfa/setup', requireAuth, authLimiter, v.mfaSetupRules, validate, c.mfaSetup);
router.post('/mfa/enable', requireAuth, mfaLimiter, v.mfaEnableRules, validate, c.mfaEnable);
router.post('/mfa/disable', requireAuth, mfaLimiter, v.mfaDisableRules, validate, c.mfaDisable);
router.post('/mfa/backup-codes', requireAuth, mfaLimiter, v.mfaBackupCodesRules, validate, c.mfaRegenerateBackupCodes);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/authRoutes.js
// =============================================================