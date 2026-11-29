// =============================================================
// FILE: backend/src/routes/reviewRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller reviews, mounted at /api/reviews. Reading is public (the
//   signed-in /seller/:sellerId/mine lookup aside); every
//   write needs a signed-in user. The admin action lives in
//   adminRoutes.js (PATCH /api/admin/reviews/:id).
// =============================================================

'use strict';

const express = require('express');
const c = require('../controllers/reviewController');
const v = require('../validators/reviewValidators');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { reviewLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.get('/seller/:sellerId', v.sellerIdRule, validate, c.listSellerReviews);
router.get('/seller/:sellerId/mine', requireAuth, v.sellerIdRule, validate, c.getMyReview);
router.post('/seller/:sellerId', requireAuth, reviewLimiter, v.writeReviewRules, validate, c.createReview);
router.patch('/:id', requireAuth, reviewLimiter, v.editReviewRules, validate, c.updateReview);
router.delete('/:id', requireAuth, v.reviewIdRule, validate, c.deleteReview);
router.post('/:id/reply', requireAuth, requireRole('seller'), reviewLimiter, v.replyRules, validate, c.replyToReview);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/reviewRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
