// =============================================================
// FILE: backend/src/routes/favoriteRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The current user's saved cars and their target prices. Saving or
//   un-saving a car is POST /api/vehicles/:id/favorite.
// =============================================================

'use strict';

const express = require('express');
const { body, param } = require('express-validator');
const { listMyFavorites, setTarget, clearTarget } = require('../controllers/favoriteController');
const { requireAuth } = require('../middleware/auth');
const { favoriteLimiter } = require('../middleware/rateLimiters');
const validate = require('../middleware/validate');

const router = express.Router();

const vehicleIdRule = [param('vehicleId').isMongoId().withMessage('Invalid vehicle id')];
const targetRules = [...vehicleIdRule, body('amount').exists().withMessage('Enter your target price')];

router.get('/', requireAuth, listMyFavorites);
router.put('/:vehicleId/target', requireAuth, favoriteLimiter, targetRules, validate, setTarget);
router.delete('/:vehicleId/target', requireAuth, favoriteLimiter, vehicleIdRule, validate, clearTarget);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/favoriteRoutes.js
// PROJECT: Rotavo Motors
// =============================================================