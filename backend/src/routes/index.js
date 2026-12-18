// =============================================================
// FILE: backend/src/routes/index.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Single mount point for all Rotavo Motors API routers. CSRF
//   protection, rate limiting and user lookup are applied before
//   this router in app.js.
//
//   Two health checks, for two different jobs:
//     GET /api/health  LIVENESS. Always 200 while the process is up.
//                      Point the host's "restart if unhealthy" check
//                      here, so a short database outage does not make
//                      the host restart a perfectly good server.
//     GET /api/ready   READINESS. 200 only when the database answers a
//                      ping, otherwise 503. Point uptime monitors and
//                      load balancers here.
//   Both are deliberately minimal: no versions, uptime or host details.
// =============================================================

'use strict';

const express = require('express');
const mongoose = require('mongoose');

const authRoutes = require('./authRoutes');
const vehicleRoutes = require('./vehicleRoutes');
const inquiryRoutes = require('./inquiryRoutes');
const favoriteRoutes = require('./favoriteRoutes');
const sellerRoutes = require('./sellerRoutes');
const teamRoutes = require('./teamRoutes');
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
const seoRoutes = require('./seoRoutes');
const messageRoutes = require('./messageRoutes');
const reviewRoutes = require('./reviewRoutes');
const offerRoutes = require('./offerRoutes');
const paymentRoutes = require('./paymentRoutes');
const financeRoutes = require('./financeRoutes');
const unsubscribeRoutes = require('./unsubscribeRoutes');
const clientErrorRoutes = require('./clientErrorRoutes');

const { createInquiry } = require('../controllers/inquiryController');
const { createOffer } = require('../controllers/offerController');
const { createRules: createOfferRules } = require('../validators/offerValidators');
const { getViewingSlots, createViewing } = require('../controllers/viewingController');

const { createRules } = require('../validators/inquiryValidators');
const { createViewingRules, slotQueryRules } = require('../validators/viewingValidators');

const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { inquiryLimiter, bookingLimiter, offerLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

// Liveness: the process is running. Reports the database state but never fails on it.
router.get('/health', (req, res) => {
  res.status(200).json({
    ok: true,
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

// Readiness: the database actually answers.
router.get('/ready', async (req, res) => {
  let dbOk = false;
  if (mongoose.connection.readyState === 1) {
    try {
      await mongoose.connection.db.admin().ping();
      dbOk = true;
    } catch (err) {
      dbOk = false;
    }
  }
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
router.use('/seo', seoRoutes);
router.use('/messages', messageRoutes);
router.use('/reviews', reviewRoutes);
router.use('/offers', offerRoutes);
router.use('/payments', paymentRoutes);
router.use('/team', teamRoutes);
router.use('/finance', financeRoutes);
router.use('/unsubscribe', unsubscribeRoutes);
router.use('/client-errors', clientErrorRoutes);

// Seller sub-routes before generic /:id
router.use('/sellers/me', sellerViewingRoutes);
router.use('/sellers', sellerRoutes);

// Nested actions
router.post('/vehicles/:vehicleId/inquiries', inquiryLimiter, createRules, validate, createInquiry);
router.post('/vehicles/:vehicleId/offers', requireAuth, offerLimiter, createOfferRules, validate, createOffer);
router.get('/vehicles/:id/viewing-slots', slotQueryRules, validate, getViewingSlots);
router.post('/vehicles/:id/viewings', requireAuth, bookingLimiter, createViewingRules, validate, createViewing);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/index.js
// PROJECT: Rotavo Motors
// =============================================================