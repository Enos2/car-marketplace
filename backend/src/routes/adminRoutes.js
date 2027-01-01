// =============================================================
// FILE: backend/src/routes/adminRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   All administrator routes for Rotavo Motors, mounted at
//   /api/admin. Every route requires a signed-in administrator
//   (and, when ADMIN_REQUIRE_MFA is on, a session that passed
//   two-factor verification; see middleware/auth.js). Includes the
//   promoted-listings overview (GET /promotions), the promotion
//   payments list (GET /payments, PATCH /payments/:id/refunded),
//   the promotion revenue report (GET /revenue?days=, and
//   /revenue.csv?days= to download it), the security overview
//   (GET /security) and the Best match inspector (GET /ranking,
//   GET /ranking/:id) and the audit trail as a CSV download
//   (GET /audit-logs.csv?action=&from=&to=), and two tools for an account in
//   danger: POST /users/:id/sign-out (end every session) and POST
//   /users/:id/unlock (clear a sign-in lockout), each with a written reason,
//   and GET /users/:id/activity (one account's recent security events).
// =============================================================

'use strict';

const express = require('express');
const {
  dashboard, listListings, moderateVehicle,
  listUsers, setUserStatus,
  listReports, resolveReport,
  listAuditLogs,
} = require('../controllers/adminController');
const {
  moderateVehicleRules,
  moderateAuctionRules,
  userStatusRules,
  resolveReportRules,
} = require('../validators/adminValidators');
const { listAuctions, moderateAuction } = require('../controllers/adminAuctionController');
const { listVerifications, getVerification, reviewVerification } = require('../controllers/adminVerificationController');
const { reviewVerificationRules, verificationIdRule } = require('../validators/verificationValidators');
const { moderateReview, listReviewsForAdmin } = require('../controllers/reviewController');
const { moderateReviewRules } = require('../validators/reviewValidators');
const { analytics } = require('../controllers/adminAnalyticsController');
const { listOffers, getOffer, cancelOffer } = require('../controllers/adminOfferController');
const { listPromotions } = require('../controllers/adminPromotionController');
const { getSecurityOverview } = require('../controllers/adminSecurityController');
const { signOutEverywhere, unlockAccount } = require('../controllers/adminAccountSecurityController');
const { getUserActivity } = require('../controllers/adminAccountActivityController');
const { listPayments, markRefunded } = require('../controllers/adminPaymentController');
const { getRevenue, exportRevenueCsv } = require('../controllers/adminRevenueController');
const { exportAuditLogs } = require('../controllers/adminAuditExportController');
const { getOverview: getRankingOverview, getListingRanking } = require('../controllers/adminRankingController');
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const adminViewingRoutes = require('./adminViewingRoutes');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

router.get('/dashboard', dashboard);
router.get('/analytics', analytics);
router.get('/listings', listListings);
router.patch('/listings/:id/moderate', moderateVehicleRules, validate, moderateVehicle);
router.get('/users', listUsers);
router.patch('/users/:id/status', userStatusRules, validate, setUserStatus);
const reasonRules = [param('id').isMongoId(), body('reason').isString().trim().isLength({ min: 5, max: 300 })];
router.get('/users/:id/activity', [param('id').isMongoId()], validate, getUserActivity);
router.post('/users/:id/sign-out', reasonRules, validate, signOutEverywhere);
router.post('/users/:id/unlock', reasonRules, validate, unlockAccount);
router.get('/reports', listReports);
router.patch('/reports/:id', resolveReportRules, validate, resolveReport);
router.get('/audit-logs', listAuditLogs);
router.get('/audit-logs.csv', exportAuditLogs);
router.get('/security', getSecurityOverview);
router.get('/ranking', getRankingOverview);
router.get('/ranking/:id', [param('id').isMongoId()], validate, getListingRanking);

// Reviews
router.get('/reviews', listReviewsForAdmin);
router.patch('/reviews/:id', moderateReviewRules, validate, moderateReview);

// Seller verification
router.get('/verifications', listVerifications);
router.get('/verifications/:id', verificationIdRule, validate, getVerification);
router.patch('/verifications/:id', reviewVerificationRules, validate, reviewVerification);

// Offers (disputes and stuck deals)
router.get('/offers', listOffers);
router.get('/offers/:id', [param('id').isMongoId()], validate, getOffer);
router.post('/offers/:id/cancel', [param('id').isMongoId(), body('reason').isString().isLength({ min: 5, max: 300 })], validate, cancelOffer);

// Promoted listings (switch one off with DELETE /api/vehicles/:id/promote)
router.get('/promotions', listPromotions);

// Promotion payments (money taken but promotion not started, mismatches, refunds)
router.get('/payments', listPayments);
router.get('/revenue', getRevenue);
router.get('/revenue.csv', exportRevenueCsv);
router.patch('/payments/:id/refunded', [param('id').isMongoId(), body('note').optional().isString().isLength({ max: 300 })], validate, markRefunded);

// Auctions
router.get('/auctions', listAuctions);
router.patch('/auctions/:id/moderate', moderateAuctionRules, validate, moderateAuction);

// Viewings (nested)
router.use('/viewings', adminViewingRoutes);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/adminRoutes.js
// PROJECT: Rotavo Motors
// =============================================================