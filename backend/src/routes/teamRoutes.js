// =============================================================
// FILE: backend/src/routes/teamRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Dealer team endpoints, mounted at /api/team. Owners invite and
//   remove staff; staff accept an invitation or leave a team.
// =============================================================

'use strict';

const express = require('express');
const { param } = require('express-validator');
const { listTeam, listMemberships, invite, accept, remove } = require('../controllers/teamController');
const validate = require('../middleware/validate');
const { teamLimiter } = require('../middleware/rateLimiters');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const seller = [requireAuth, requireRole('seller')];

router.get('/', ...seller, listTeam);
router.get('/memberships', ...seller, listMemberships);
router.post('/invite', ...seller, teamLimiter, invite);
router.post('/accept', ...seller, teamLimiter, accept);
router.delete('/:id', ...seller, teamLimiter, param('id').isMongoId().withMessage('Invalid id'), validate, remove);

module.exports = router;

// =============================================================
// END OF FILE: backend/src/routes/teamRoutes.js
// PROJECT: Rotavo Motors
// =============================================================
