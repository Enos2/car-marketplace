// =============================================================
// FILE: backend/src/validators/messageValidators.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   express-validator chains for messaging. Shape and size only;
//   the content rules live in services/messageService.js.
// =============================================================

'use strict';

const { body, param } = require('express-validator');

const threadIdRule = [param('id').isMongoId()];

const postMessageRules = [
  param('id').isMongoId(),
  body('body').isString().withMessage('Message text is required').isLength({ max: 4000 }),
];

module.exports = { threadIdRule, postMessageRules };

// =============================================================
// END OF FILE: backend/src/validators/messageValidators.js
// PROJECT: Rotavo Motors
// =============================================================
