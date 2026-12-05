// =============================================================
// FILE: backend/src/routes/financeRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public finance calculator, mounted at /api/finance.
//     GET /api/finance/estimate
//   Limited to 60 requests a minute per address. Read-only, no sign-in.
// =============================================================

'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { makeStore } = require('../middleware/rateLimitStore');
const { estimate } = require('../controllers/financeController');

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
  store: makeStore('finance'),
  passOnStoreError: true,
});

const router = express.Router();
router.get('/estimate', limiter, estimate);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/financeRoutes.js
// PROJECT: Rotavo Motors
// =============================================================