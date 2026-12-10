// =============================================================
// FILE: backend/src/controllers/adminAuditExportController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/admin/audit-logs.csv?action=&from=YYYY-MM-DD&to=YYYY-MM-DD
//   Downloads the audit trail (newest first, at most 5000 lines) as a CSV
//   file for a review or an investigation. The download is itself written
//   to the audit log ("audit.exported"), so taking a copy of the trail
//   always leaves a trace. Admins only; never cached.
// =============================================================

'use strict';

const AuditLog = require('../models/AuditLog');
const { buildFilter, buildAuditCsv } = require('../services/auditCsv');
const audit = require('../services/auditService');
const asyncHandler = require('../utils/asyncHandler');

const MAX_ROWS = 5000;

const exportAuditLogs = asyncHandler(async (req, res) => {
  const filter = buildFilter({ action: req.query.action, from: req.query.from, to: req.query.to });
  const logs = await AuditLog.find(filter)
    .sort({ createdAt: -1 })
    .limit(MAX_ROWS)
    .populate('actor', 'name email')
    .lean();

  await audit.record(req, {
    actor: req.userId,
    action: 'audit.exported',
    targetType: 'user',
    targetId: req.userId,
    metadata: { rows: logs.length, action: req.query.action || '', from: req.query.from || '', to: req.query.to || '' },
  });
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="rotavo-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'no-store',
  });
  res.send(buildAuditCsv(logs));
});

module.exports = { exportAuditLogs, MAX_ROWS };

// =============================================================
// END OF FILE: backend/src/controllers/adminAuditExportController.js
// PROJECT: Rotavo Motors
// =============================================================