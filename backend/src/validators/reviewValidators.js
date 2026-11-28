// =============================================================
// FILE: backend/src/validators/reviewValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   express-validator chains for reviews. Shape and size only; the
//   content rules are in services/reviewService.js.
// =============================================================

'use strict';

const { body, param } = require('express-validator');

const sellerIdRule = [param('sellerId').isMongoId()];
const reviewIdRule = [param('id').isMongoId()];

const writeReviewRules = [
  param('sellerId').isMongoId(),
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be 1 to 5'),
  body('comment').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
];

const editReviewRules = [
  param('id').isMongoId(),
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be 1 to 5'),
  body('comment').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
];

const replyRules = [param('id').isMongoId(), body('reply').isString().isLength({ min: 1, max: 2000 })];

const moderateReviewRules = [
  param('id').isMongoId(),
  body('action').isIn(['remove', 'restore']),
  body('reason').isString().trim().isLength({ min: 5, max: 500 }),
];

module.exports = { sellerIdRule, reviewIdRule, writeReviewRules, editReviewRules, replyRules, moderateReviewRules };

// =============================================================
// END OF FILE: backend/src/validators/reviewValidators.js
// PROJECT: Rotavo Motors
// =============================================================
