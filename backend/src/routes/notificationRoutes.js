// =============================================================
// FILE: backend/src/routes/notificationRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   In-app notification routes, mounted at /api/notifications.
//   Every route needs a signed-in user.
// =============================================================

'use strict';

const express = require('express');
const { param } = require('express-validator');
const c = require('../controllers/notificationController');
const prefsC = require('../controllers/notificationPrefsController');
const validate = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

router.get('/preferences', prefsC.getPrefs);
router.put('/preferences', prefsC.setPrefs);
router.get('/', c.list);
router.get('/unread-count', c.unreadCount);
router.post('/read-all', c.markAllRead);
router.patch('/:id/read', param('id').isMongoId(), validate, c.markRead);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/notificationRoutes.js
// =============================================================
