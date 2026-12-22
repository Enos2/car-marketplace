// =============================================================
// FILE: backend/src/controllers/accountActivityController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/auth/activity - the signed-in person's own recent security
//   events (see services/accountActivity.js). Always filtered by the
//   caller's own id taken from the session, never from the request.
//   GET /api/auth/activity.csv - the same events (up to EXPORT_LIMIT) as a CSV
//   download; never cached.
// =============================================================

'use strict';

const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const { ACTIONS, LIMIT, EXPORT_LIMIT, buildActivity } = require('../services/accountActivity');
const { buildActivityCsv } = require('../services/activityCsv');

const listMyActivity = asyncHandler(async (req, res) => {
  const rows = await AuditLog.find({ actor: req.userId, action: { $in: ACTIONS } })
    .sort({ createdAt: -1 })
    .limit(LIMIT)
    .select('action createdAt ip userAgent')
    .lean();
  res.json({ data: buildActivity(rows) });
});

const exportMyActivity = asyncHandler(async (req, res) => {
  const rows = await AuditLog.find({ actor: req.userId, action: { $in: ACTIONS } })
    .sort({ createdAt: -1 })
    .limit(EXPORT_LIMIT)
    .select('action createdAt ip userAgent')
    .lean();
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="rotavo-security-activity-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'no-store',
  });
  res.send(buildActivityCsv(buildActivity(rows, EXPORT_LIMIT)));
});

module.exports = { listMyActivity, exportMyActivity };

// =============================================================
// END OF FILE: backend/src/controllers/accountActivityController.js
// PROJECT: Rotavo Motors
// =============================================================