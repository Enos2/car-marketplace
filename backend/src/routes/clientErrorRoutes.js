// =============================================================
// FILE: backend/src/routes/clientErrorRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public route mounted at /api/client-errors. The website reports a
//   crashed page here. Open to everyone (a crash can happen before
//   sign-in), so it has its own rate limit and the usual origin and
//   CSRF checks still apply. It only writes one redacted log line.
// =============================================================

'use strict';

const express = require('express');
const { reportClientError } = require('../controllers/clientErrorController');
const { clientErrorLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.post('/', clientErrorLimiter, reportClientError);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/clientErrorRoutes.js
// PROJECT: Rotavo Motors
// =============================================================