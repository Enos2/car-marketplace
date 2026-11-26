// =============================================================
// FILE: backend/src/routes/index.js
// =============================================================
// Purpose:
//   Single mount point for all Rotavo Motors API routers. CSRF
//   protection, rate limiting and user lookup are applied before
//   this router in app.js.
// =============================================================

'use strict';

const express = require('express');
const mongoose = require('mongoose');

const authRoutes = require('./authRoutes');
const vehicleRoutes = require('./vehicleRoutes');
const inquiryRoutes = require('./inquiryRoutes');
const favoriteRoutes = require('./favoriteRoutes');
const sellerRoutes = require('./sellerRoutes');
const adminRoutes = require('./adminRoutes');
const exchangeRoutes = require('./exchangeRoutes');
const viewingRoutes = require('./viewingRoutes');
const sellerViewingRoutes = require('./sellerViewingRoutes');
const savedSearchRoutes = require('./savedSearchRoutes');
const reportRoutes = require('./reportRoutes');
const metaRoutes = require('./metaRoutes');
const auctionRoutes = require('./auctionRoutes');
const notificationRoutes = require('./notificationRoutes');
const accountRoutes = require('./accountRoutes');

const { createInquiry } = require('../controllers/inquiryController');
const { getViewingSlots, createViewing } = require('../controllers/viewingController');

const { createRules } = require('../validators/inquiryValidators');
const { createViewingRules, slotQueryRules } = require('../validators/viewingValidators');

const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { inquiryLimiter, bookingLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

// Health
router.get('/health', async (req, res) => {
  // Deliberately minimal: no uptime, versions or host details.
  const dbOk = mongoose.connection.readyState === 1;
  res.status(dbOk ? 200 : 503).json({
    ok: dbOk,
    db: dbOk ? 'connected' : 'disconnected',
  });
});

// Feature routers
router.use('/auth', authRoutes);
router.use('/vehicles', vehicleRoutes);
router.use('/inquiries', inquiryRoutes);
router.use('/favorites', favoriteRoutes);
router.use('/admin', adminRoutes);
router.use('/exchange', exchangeRoutes);
router.use('/viewings', viewingRoutes);
router.use('/saved-searches', savedSearchRoutes);
router.use('/reports', reportRoutes);
router.use('/meta', metaRoutes);
router.use('/auctions', auctionRoutes);
router.use('/notifications', notificationRoutes);
router.use('/account', accountRoutes);

// Seller sub-routes before generic /:id
router.use('/sellers/me', sellerViewingRoutes);
router.use('/sellers', sellerRoutes);

// Nested actions
router.post('/vehicles/:vehicleId/inquiries', inquiryLimiter, createRules, validate, createInquiry);
router.get('/vehicles/:id/viewing-slots', slotQueryRules, validate, getViewingSlots);
router.post('/vehicles/:id/viewings', requireAuth, bookingLimiter, createViewingRules, validate, createViewing);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/index.js
// =============================================================