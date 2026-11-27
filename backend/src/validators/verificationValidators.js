// =============================================================
// FILE: backend/src/validators/verificationValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   express-validator chains for seller verification:
//     - submitVerificationRules   a seller sends their details
//     - reviewVerificationRules   an admin approves, rejects or revokes
//
//   These only check the SHAPE and size of the input. The real rules
//   (ID format, status transitions) live in
//   services/sellerVerificationService.js. A reason of at least 5
//   characters is required to reject or revoke, because the seller
//   is shown it.
// =============================================================

'use strict';

const { body, param } = require('express-validator');
const { REVIEW_ACTIONS, REASON_REQUIRED, REASON_MIN } = require('../services/sellerVerificationService');

const submitVerificationRules = [
  body('legalName').isString().withMessage('Legal name is required').isLength({ max: 200 }),
  body('nationalId').isString().withMessage('ID or passport number is required').isLength({ max: 40 }),
  body('businessRegNumber').optional({ values: 'falsy' }).isString().isLength({ max: 60 }),
];

const reviewVerificationRules = [
  param('id').isMongoId(),
  body('action').isIn(REVIEW_ACTIONS),
  body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
  body('reason').custom((value, { req }) => {
    if (!REASON_REQUIRED.includes(req.body.action)) return true;
    if (typeof value === 'string' && value.trim().length >= REASON_MIN) return true;
    throw new Error(`A reason of at least ${REASON_MIN} characters is required for this action`);
  }),
];

const verificationIdRule = [param('id').isMongoId()];

module.exports = { submitVerificationRules, reviewVerificationRules, verificationIdRule };

// =============================================================
// END OF FILE: backend/src/validators/verificationValidators.js
// =============================================================
