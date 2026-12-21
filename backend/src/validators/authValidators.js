// =============================================================
// FILE: backend/src/validators/authValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Request validation for every authentication endpoint:
//   register, login, second-factor login, password change,
//   password reset, email verification, email address change and
//   two-factor management.
//   Passwords must be 10-128 characters with upper case, lower
//   case and a number, and must not be one of the most guessed
//   passwords or contain the person's email name or name
//   (services/passwordPolicy.js).
// =============================================================

'use strict';

const { body, param } = require('express-validator');
const { weakReason } = require('../services/passwordPolicy');

const PASSWORD_MIN = 10;

function strongPasswordField(field = 'password') {
  return body(field)
    .isString().withMessage('Password is required')
    .isLength({ min: PASSWORD_MIN, max: 128 })
    .withMessage(`Password must be ${PASSWORD_MIN}-128 characters`)
    .matches(/[A-Z]/).withMessage('Password must contain an uppercase letter')
    .matches(/[a-z]/).withMessage('Password must contain a lowercase letter')
    .matches(/[0-9]/).withMessage('Password must contain a number')
    .custom((value, { req }) => {
      const reason = weakReason(value, { email: req.body && req.body.email, name: req.body && req.body.name });
      if (reason) throw new Error(reason);
      return true;
    });
}

const codeField = body('code')
  .isString().withMessage('Code is required')
  .trim()
  .isLength({ min: 6, max: 20 })
  .withMessage('Enter the 6-digit code or a backup code');

// Optional: the language the person is reading the site in (for the emails we send them).
const languageField = body('language').optional({ values: 'falsy' }).isIn(['en', 'sw']).withMessage('Choose English or Kiswahili');

const registerRules = [
  body('name').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Name must be 2-120 characters'),
  body('email').isEmail().withMessage('Enter a valid email').normalizeEmail(),
  strongPasswordField('password'),
  body('role').optional().isIn(['buyer', 'seller']),
  body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ max: 32 }),
  languageField,
];

const loginRules = [
  body('email').isEmail().normalizeEmail(),
  body('password').isString().isLength({ min: 1, max: 128 }),
];

const mfaLoginRules = [
  body('challengeToken').isString().isLength({ min: 20, max: 2000 }),
  codeField,
];

const changePasswordRules = [
  body('currentPassword').isString().isLength({ min: 1, max: 128 }),
  strongPasswordField('newPassword'),
];

const forgotPasswordRules = [body('email').isEmail().normalizeEmail(), languageField];

const resetPasswordRules = [
  body('token').isString().isLength({ min: 20, max: 200 }),
  strongPasswordField('password'),
];

const changeEmailRules = [
  body('password').isString().isLength({ min: 1, max: 128 }),
  body('newEmail').isEmail().withMessage('Enter a valid email').isLength({ max: 254 }).normalizeEmail(),
];

const confirmEmailChangeRules = [body('token').isString().isLength({ min: 20, max: 200 })];

const verifyEmailRules = [body('token').isString().isLength({ min: 20, max: 200 })];

const mfaSetupRules = [body('password').isString().isLength({ min: 1, max: 128 })];

const mfaEnableRules = [codeField];

const mfaDisableRules = [
  body('password').isString().isLength({ min: 1, max: 128 }),
  codeField,
];

const mfaBackupCodesRules = mfaDisableRules;

const sessionIdRule = [param('id').isUUID().withMessage('Invalid session id')];

module.exports = {
  registerRules,
  loginRules,
  mfaLoginRules,
  changePasswordRules,
  forgotPasswordRules,
  resetPasswordRules,
  verifyEmailRules,
  changeEmailRules,
  confirmEmailChangeRules,
  mfaSetupRules,
  mfaEnableRules,
  mfaDisableRules,
  mfaBackupCodesRules,
  sessionIdRule,
};

// =============================================================
// END OF FILE: backend/src/validators/authValidators.js
// =============================================================