// =============================================================
// FILE: backend/src/controllers/accountActivityController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/auth/activity - the signed-in person's own recent security
//   events (see services/accountActivity.js). Always filtered by the
//   caller's own id taken from the session, never from the request.
// =============================================================

'use strict';

const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const { ACTIONS, LIMIT, buildActivity } = require('../services/accountActivity');

const listMyActivity = asyncHandler(async (req, res) => {
  const rows = await AuditLog.find({ actor: req.userId, action: { $in: ACTIONS } })
    .sort({ createdAt: -1 })
    .limit(LIMIT)
    .select('action createdAt ip userAgent')
    .lean();
  res.json({ data: buildActivity(rows) });
});

module.exports = { listMyActivity };

// =============================================================
// END OF FILE: backend/src/controllers/accountActivityController.js
// PROJECT: Rotavo Motors
// =============================================================