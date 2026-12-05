// =============================================================
// FILE: backend/src/routes/sellerRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public seller profile + own profile management + own stats.
// =============================================================

'use strict';

const express = require('express');
const {
  getPublicSeller,
  getPublicSellerVehicles,
  getMyProfile,
  updateMyProfile,
  getMyStats,
} = require('../controllers/sellerController');
const { getMyVerification, submitMyVerification } = require('../controllers/sellerVerificationController');
const { submitVerificationRules } = require('../validators/verificationValidators');
const { getMySlug, setMySlug, getSellerBySlug } = require('../controllers/storefrontController');
const { getMySummary } = require('../controllers/sellerSummaryController');
const validate = require('../middleware/validate');
const { accountLimiter } = require('../middleware/rateLimiters');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// ----- Own profile (must come before /:id) -------------------
router.get('/me', requireAuth, requireRole('seller', 'admin'), getMyProfile);
router.patch('/me', requireAuth, requireRole('seller', 'admin'), updateMyProfile);
router.get('/me/verification', requireAuth, requireRole('seller'), getMyVerification);
router.post('/me/verification', requireAuth, requireRole('seller'), accountLimiter, submitVerificationRules, validate, submitMyVerification);
router.get('/me/slug', requireAuth, requireRole('seller'), getMySlug);
router.put('/me/slug', requireAuth, requireRole('seller'), accountLimiter, setMySlug);
router.get('/by-slug/:slug', getSellerBySlug);
router.get('/me/stats', requireAuth, requireRole('seller', 'admin'), getMyStats);
router.get('/me/summary', requireAuth, requireRole('seller', 'admin'), getMySummary);

// ----- Public profile ----------------------------------------
router.get('/:id', getPublicSeller);
router.get('/:id/vehicles', getPublicSellerVehicles);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/sellerRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
