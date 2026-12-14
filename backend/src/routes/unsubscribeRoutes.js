// =============================================================
// FILE: backend/src/routes/unsubscribeRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public route mounted at /api/unsubscribe. The signed link in a digest
//   email is the proof, so no sign-in is needed. It is rate limited per
//   address like the other link-based routes, and the usual origin and
//   CSRF checks still apply because it changes data.
// =============================================================

'use strict';

const express = require('express');
const { unsubscribe } = require('../controllers/unsubscribeController');
const { passwordResetLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.post('/', passwordResetLimiter, unsubscribe);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/unsubscribeRoutes.js
// PROJECT: Rotavo Motors
// =============================================================