// =============================================================
// FILE: backend/src/routes/messageRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer/seller conversations, mounted at /api/messages. Every route
//   needs a signed-in user; the controller checks that the user is the
//   buyer or the seller of the conversation.
// =============================================================

'use strict';

const express = require('express');
const { listThreads, unreadCount, getThread, postMessage } = require('../controllers/messageController');
const { threadIdRule, postMessageRules } = require('../validators/messageValidators');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { messageLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.use(requireAuth);

router.get('/threads', listThreads);
router.get('/unread-count', unreadCount);
router.get('/threads/:id', threadIdRule, validate, getThread);
router.post('/threads/:id', messageLimiter, postMessageRules, validate, postMessage);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/messageRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
