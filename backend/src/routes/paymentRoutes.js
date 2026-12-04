// =============================================================
// FILE: backend/src/routes/paymentRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Payment routes for paid promotions, mounted at /api/payments.
//
//   Two routers are exported:
//     default            the signed-in routes (config, start, mine, one)
//     webhookRouter      the provider's result. app.js mounts it BEFORE the
//                        CSRF check, because Safaricom cannot send a CSRF
//                        token. Its protection is the secret token in the
//                        URL, a body check, and a confirmation call to the
//                        provider (see services/paymentService.js).
// =============================================================

'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { param, body } = require('express-validator');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { makeStore } = require('../middleware/rateLimitStore');
const c = require('../controllers/paymentController');

const startLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment attempts. Try again later.' },
  store: makeStore('paymentStart'),
  passOnStoreError: true,
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests.' },
  store: makeStore('paymentWebhook'),
  passOnStoreError: true,
});

const router = express.Router();
router.use(requireAuth);

router.get('/config', requireRole('seller', 'admin'), c.getConfig);
router.get('/mine', requireRole('seller', 'admin'), c.listMine);
router.post(
  '/promotions/:vehicleId',
  requireRole('seller', 'admin'),
  startLimiter,
  [param('vehicleId').isMongoId(), body('phone').isString().isLength({ min: 9, max: 20 })],
  validate,
  c.startPromotion
);
router.get('/:id', requireRole('seller', 'admin'), [param('id').isMongoId()], validate, c.getOne);

const webhookRouter = express.Router();
webhookRouter.post('/:provider/:paymentId/:token', webhookLimiter, c.webhook);

module.exports = router;
module.exports.webhookRouter = webhookRouter;

// =============================================================
// END OF FILE: backend/src/routes/paymentRoutes.js
// =============================================================
