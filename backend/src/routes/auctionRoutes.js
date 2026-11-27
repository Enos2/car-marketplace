// =============================================================
// FILE: backend/src/routes/auctionRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public + seller auction routes for Rotavo Motors. Admin routes
//   live in adminRoutes.js.
//
//   Bidding needs a signed-in account (and a verified email when
//   REQUIRE_VERIFIED_EMAIL is on) and has its own tight rate limit.
// =============================================================

'use strict';

const express = require('express');
const { param } = require('express-validator');
const {
  listAuctions,
  getAuction,
  createAuction,
  placeBid,
  listMyAuctions,
  cancelMyAuction,
} = require('../controllers/auctionController');
const validate = require('../middleware/validate');
const { requireAuth, requireRole, requireVerifiedEmail } = require('../middleware/auth');
const { bidLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

const idRule = [param('id').isMongoId()];

// Seller (declared before '/:id' so "me" is never read as an id)
router.get('/me/list', requireAuth, requireRole('seller', 'admin'), listMyAuctions);

// Public
router.get('/', listAuctions);
router.get('/:id', idRule, validate, getAuction);

// Seller actions
router.post('/', requireAuth, requireRole('seller', 'admin'), createAuction);
router.post('/:id/cancel', requireAuth, requireRole('seller', 'admin'), idRule, validate, cancelMyAuction);

// Bidding
router.post('/:id/bids', requireAuth, requireVerifiedEmail, bidLimiter, idRule, validate, placeBid);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/auctionRoutes.js
// =============================================================
