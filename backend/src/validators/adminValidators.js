// =============================================================
// FILE: backend/src/validators/adminValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   express-validator chains for admin moderation endpoints.
//   Destructive or buyer-visible decisions (reject, remove, restore,
//   suspend, cancel) must carry a written reason of at least 5
//   characters. The reason is saved in the moderation record and
//   the audit log, and shown to the seller.
// =============================================================

'use strict';

const { body, param } = require('express-validator');

const REASON_REQUIRED_VEHICLE = ['reject', 'remove', 'restore'];
const REASON_REQUIRED_AUCTION = ['reject', 'cancel'];

const reasonRule = body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 500 });

function requireReasonFor(actions) {
  return body('reason').custom((value, { req }) => {
    if (!actions.includes(req.body.action)) return true;
    if (typeof value === 'string' && value.trim().length >= 5) return true;
    throw new Error('A reason of at least 5 characters is required for this action');
  });
}

const moderateVehicleRules = [
  param('id').isMongoId(),
  body('action').isIn(['approve', 'reject', 'remove', 'restore', 'feature', 'unfeature']),
  reasonRule,
  requireReasonFor(REASON_REQUIRED_VEHICLE),
];

const moderateAuctionRules = [
  param('id').isMongoId(),
  body('action').isIn(['approve', 'reject', 'cancel', 'settle']),
  reasonRule,
  requireReasonFor(REASON_REQUIRED_AUCTION),
];

const userStatusRules = [
  param('id').isMongoId(),
  body('status').isIn(['active', 'suspended']),
  reasonRule,
  body('reason').custom((value, { req }) => {
    if (req.body.status !== 'suspended') return true;
    if (typeof value === 'string' && value.trim().length >= 5) return true;
    throw new Error('A reason of at least 5 characters is required to suspend an account');
  }),
];

const resolveReportRules = [
  param('id').isMongoId(),
  body('status').isString().trim().isLength({ min: 1, max: 40 }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
];

module.exports = {
  moderateVehicleRules,
  moderateAuctionRules,
  userStatusRules,
  resolveReportRules,
};

// =============================================================
// END OF FILE: backend/src/validators/adminValidators.js
// =============================================================
