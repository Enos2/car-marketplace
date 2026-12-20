// =============================================================
// FILE: backend/src/routes/accountRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Routes for a signed-in user's own account data, mounted at
//   /api/account:
//
//     GET  /export   download all of my data as JSON
//     POST /delete   close my account (password + typed DELETE)
//     PATCH /language  choose the language of my emails and alerts (en or sw)
//
//   All need a signed-in user. Export and deletion share a tight hourly limit;
//   the language change has its own, looser one.
//   POST /delete is covered by the global CSRF protection in app.js.
//   Deletion uses POST (not DELETE) because many proxies and clients
//   drop the body of a DELETE request.
// =============================================================

'use strict';

const express = require('express');
const { body } = require('express-validator');
const { exportMyData, deleteMyAccount } = require('../controllers/accountController');
const { setLanguage } = require('../controllers/languageController');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { accountLimiter, languageLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

const deleteRules = [
  body('password')
    .isString().withMessage('Password is required')
    .isLength({ min: 1, max: 128 }).withMessage('Password is required'),
  body('confirm')
    .isString().withMessage('Type DELETE to confirm')
    .equals('DELETE').withMessage('Type DELETE to confirm'),
];

const languageRules = [
  body('language').isString().withMessage('Choose English or Kiswahili').isIn(['en', 'sw']).withMessage('Choose English or Kiswahili'),
];

router.get('/export', requireAuth, accountLimiter, exportMyData);
router.patch('/language', requireAuth, languageLimiter, languageRules, validate, setLanguage);
router.post('/delete', requireAuth, accountLimiter, deleteRules, validate, deleteMyAccount);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/accountRoutes.js
// PROJECT: Rotavo Motors
// =============================================================