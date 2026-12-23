// =============================================================
// FILE: backend/src/validators/viewingOutcomeValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Input rules for POST /api/sellers/me/viewings/:id/outcome.
// =============================================================

'use strict';

const { param, body } = require('express-validator');

const outcomeRules = [
  param('id').isMongoId(),
  body('outcome').isString().isIn(['completed', 'no-show']),
];

module.exports = { outcomeRules };

// =============================================================
// END OF FILE: backend/src/validators/viewingOutcomeValidators.js
// PROJECT: Rotavo Motors
// =============================================================