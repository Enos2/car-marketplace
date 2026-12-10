// =============================================================
// FILE: backend/src/routes/vehicleRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Vehicle routes. Public reads (list, compare, detail, similar), protected
//   seller writes, image upload, favorite toggle, promotion start/stop,
//   a seller's own listing performance (GET /mine/:id/performance) and the
//   visitor's recently viewed cars (GET /recent?ids=) and a seller price guide
//   (GET /price-guide, signed-in sellers and admins), photo order
//   (PUT /:id/images/order) and the seller's phone
//   for signed-in buyers when the seller shares it (GET /:id/seller-contact),
//   a new draft copied from a listing (POST /:id/duplicate) and the seller's
//   own listings as a CSV file (GET /mine/export.csv) and a price change for
//   several listings at once (POST /bulk-price).
//   When PROMOTION_PRICE_KES is above 0, POST /:id/promote answers 402
//   for sellers: they pay through POST /api/payments/promotions/:vehicleId
//   instead, and the promotion starts when the payment is confirmed.
//   Administrators are not charged.
// =============================================================

'use strict';

const express = require('express');
const { body } = require('express-validator');
const {
  listMyVehicles,
  getMyVehicle,
  listVehicles,
  compareVehicles,
  renewVehicle,
  promoteVehicle,
  stopPromotion,
  getPriceHistory,
  getMarketInsight,
  setSaleStatus,
  getSimilarVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  submitForReview,
  uploadImages,
  deleteImage,
  reorderImages,
  toggleFavorite,
} = require('../controllers/vehicleController');
const {
  createRules,
  updateRules,
  idRule,
} = require('../validators/vehicleValidators');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadLimiter, importLimiter, contactRevealLimiter } = require('../middleware/rateLimiters');
const { importVehicles } = require('../controllers/vehicleImportController');
const { getPerformance } = require('../controllers/listingPerformanceController');
const { listRecent } = require('../controllers/recentVehiclesController');
const { getPriceGuide } = require('../controllers/priceGuideController');
const { getSellerContact } = require('../controllers/sellerContactController');
const { duplicateListing } = require('../controllers/duplicateListingController');
const { exportMyListings } = require('../controllers/listingExportController');
const { changePrices } = require('../controllers/bulkPriceController');
const { uploadVehicleImages } = require('../middleware/upload');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

/** Promotions cost money when PROMOTION_PRICE_KES > 0: sellers must pay first. */
function promotionIsFree(req, res, next) {
  if (env.PROMOTION_PRICE_KES > 0 && !(req.user && req.user.role === 'admin')) {
    return next(new ApiError(402, 'Promoting a listing is a paid feature. Pay with M-Pesa to start it.').withCode('PAYMENT_REQUIRED'));
  }
  return next();
}

const router = express.Router();

// ----- Public reads ------------------------------------------
router.get('/', listVehicles);
// Must be registered before '/:id', or "compare" and "mine" would be read as ids.
router.get('/compare', compareVehicles);
router.get('/recent', listRecent);
router.get('/price-guide', requireAuth, requireRole('seller', 'admin'), getPriceGuide);
router.get('/mine', requireAuth, requireRole('seller', 'admin'), listMyVehicles);
router.get('/mine/export.csv', requireAuth, requireRole('seller', 'admin'), importLimiter, exportMyListings);
router.get('/mine/:id', requireAuth, requireRole('seller', 'admin'), getMyVehicle);
router.get('/mine/:id/performance', requireAuth, requireRole('seller', 'admin'), getPerformance);
router.get('/:id/seller-contact', requireAuth, contactRevealLimiter, idRule, validate, getSellerContact);
router.get('/:id/similar', idRule, validate, getSimilarVehicles);
router.get('/:id/price-history', idRule, validate, getPriceHistory);
router.get('/:id/market', idRule, validate, getMarketInsight);
router.get('/:id', idRule, validate, getVehicleById);

// ----- Seller writes -----------------------------------------
router.post(
  '/import',
  requireAuth,
  requireRole('seller', 'admin'),
  importLimiter,
  [body('csv').isString().isLength({ min: 1, max: 100000 })],
  validate,
  importVehicles
);

router.post(
  '/bulk-price',
  requireAuth,
  requireRole('seller', 'admin'),
  importLimiter,
  [body('ids').isArray({ min: 1, max: 50 }), body('percent').exists()],
  validate,
  changePrices
);

router.post(
  '/',
  requireAuth,
  requireRole('seller', 'admin'),
  createRules,
  validate,
  createVehicle
);

router.patch(
  '/:id',
  requireAuth,
  requireRole('seller', 'admin'),
  updateRules,
  validate,
  updateVehicle
);

router.post(
  '/:id/duplicate',
  requireAuth,
  requireRole('seller', 'admin'),
  importLimiter,
  idRule,
  validate,
  duplicateListing
);

router.post(
  '/:id/sale',
  requireAuth,
  requireRole('seller', 'admin'),
  idRule,
  [body('action').isIn(['reserve', 'unreserve', 'sold'])],
  validate,
  setSaleStatus
);

router.post(
  '/:id/renew',
  requireAuth,
  requireRole('seller', 'admin'),
  idRule,
  validate,
  renewVehicle
);

router.post(
  '/:id/promote',
  requireAuth,
  requireRole('seller', 'admin'),
  promotionIsFree,
  idRule,
  validate,
  promoteVehicle
);

router.delete(
  '/:id/promote',
  requireAuth,
  requireRole('seller', 'admin'),
  idRule,
  validate,
  stopPromotion
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('seller', 'admin'),
  idRule,
  validate,
  deleteVehicle
);

router.post(
  '/:id/submit',
  requireAuth,
  requireRole('seller', 'admin'),
  idRule,
  validate,
  submitForReview
);

// ----- Images ------------------------------------------------
router.post(
  '/:id/images',
  requireAuth,
  requireRole('seller', 'admin'),
  uploadLimiter,
  idRule,
  validate,
  uploadVehicleImages,
  uploadImages
);

router.put(
  '/:id/images/order',
  requireAuth,
  requireRole('seller', 'admin'),
  idRule,
  [body('order').isArray({ min: 1, max: 50 })],
  validate,
  reorderImages
);

router.delete(
  '/:id/images/:imageId',
  requireAuth,
  requireRole('seller', 'admin'),
  validate,
  deleteImage
);

// ----- Favorites ---------------------------------------------
router.post(
  '/:id/favorite',
  requireAuth,
  idRule,
  validate,
  toggleFavorite
);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/vehicleRoutes.js
// PROJECT: Rotavo Motors
// =============================================================