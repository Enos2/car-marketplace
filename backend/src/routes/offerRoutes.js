// =============================================================
// FILE: backend/src/routes/offerRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Price-offer routes (mounted at /api/offers). Creating an offer
//   lives in routes/index.js as POST /api/vehicles/:vehicleId/offers.
//   Every route needs a signed-in user; who may do what is decided
//   per offer in the controller (only the buyer and the seller of
//   that offer can see or change it).
// =============================================================

'use strict';

const express = require('express');
const c = require('../controllers/offerController');
const v = require('../validators/offerValidators');
const validate = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { offerLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.use(requireAuth);

router.get('/mine', c.listMine);
router.get('/received', requireRole('seller', 'admin'), c.listReceived);
router.get('/for-vehicle/:vehicleId', v.vehicleIdRule, validate, c.forVehicle);
router.post('/:id/respond', offerLimiter, v.respondRules, validate, c.respond);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/offerRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
