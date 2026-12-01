// =============================================================
// FILE: backend/src/validators/offerValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   express-validator chains for price offers. Amount limits and the
//   50%-of-asking rule are enforced in services/offerRules.js, which
//   needs the listing price.
// =============================================================

'use strict';

const { body, param } = require('express-validator');

const vehicleIdRule = [param('vehicleId').isMongoId()];

const createRules = [
  param('vehicleId').isMongoId(),
  body('amount').exists().withMessage('amount is required'),
  body('message').optional({ values: 'null' }).isString().isLength({ max: 600 }),
];

const respondRules = [
  param('id').isMongoId(),
  body('action').isIn(['accept', 'decline', 'counter', 'withdraw']),
  body('amount').optional({ values: 'null' }),
  body('message').optional({ values: 'null' }).isString().isLength({ max: 600 }),
];

module.exports = { vehicleIdRule, createRules, respondRules };

// =============================================================
// END OF FILE: backend/src/validators/offerValidators.js
// PROJECT: Rotavo Motors
// =============================================================
