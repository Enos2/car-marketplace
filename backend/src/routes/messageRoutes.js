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
const { listBlocks, blockUser, unblockUser } = require('../controllers/blockController');
const { param } = require('express-validator');
const { listThreads, unreadCount, getThread, postMessage } = require('../controllers/messageController');
const { threadIdRule, postMessageRules } = require('../validators/messageValidators');
const validate = require('../middleware/validate');
const { listTemplates, createTemplate, deleteTemplate } = require('../controllers/replyTemplateController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { messageLimiter } = require('../middleware/rateLimiters');

const router = express.Router();

router.use(requireAuth);

const userIdRule = [param('userId').isMongoId()];
const templateIdRule = [param('id').isMongoId()];

router.get('/blocks', listBlocks);
router.post('/blocks/:userId', userIdRule, validate, blockUser);
router.delete('/blocks/:userId', userIdRule, validate, unblockUser);

router.get('/templates', requireRole('seller'), listTemplates);
router.post('/templates', requireRole('seller'), messageLimiter, createTemplate);
router.delete('/templates/:id', requireRole('seller'), messageLimiter, templateIdRule, validate, deleteTemplate);

router.get('/threads', listThreads);
router.get('/unread-count', unreadCount);
router.get('/threads/:id', threadIdRule, validate, getThread);
router.post('/threads/:id', messageLimiter, postMessageRules, validate, postMessage);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/messageRoutes.js
// PROJECT: Rotavo Motors
// =============================================================