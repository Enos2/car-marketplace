// =============================================================
// FILE: backend/src/controllers/securityCheckupController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/auth/checkup - the signed-in person's own security checkup
//   (see services/securityCheckup.js). Every lookup uses the caller's own
//   id from the session, never one from the request. Backup codes are only
//   COUNTED; the stored hashes are never returned.
// =============================================================

'use strict';

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const sessions = require('../services/sessionService');
const { buildCheckup, FAILED_ACTIONS, FAILED_WINDOW_DAYS } = require('../services/securityCheckup');

const getMyCheckup = asyncHandler(async (req, res) => {
  const now = new Date();
  const since = new Date(now.getTime() - FAILED_WINDOW_DAYS * 86400000);

  const [user, sessionList, failedRecent] = await Promise.all([
    User.findById(req.userId)
      .select('+mfa.backupCodeHashes emailVerifiedAt mfa.enabled passwordChangedAt createdAt')
      .lean(),
    sessions.listSessions(req.userId, req.auth && req.auth.sid),
    AuditLog.countDocuments({ actor: req.userId, action: { $in: FAILED_ACTIONS }, createdAt: { $gte: since } }),
  ]);
  if (!user) throw ApiError.unauthorized('Authentication required');

  const backupCodesLeft = ((user.mfa && user.mfa.backupCodeHashes) || []).length;
  res.json({
    data: buildCheckup({
      user,
      sessionCount: Array.isArray(sessionList) ? sessionList.length : 0,
      failedRecent,
      backupCodesLeft,
      now,
    }),
  });
});

module.exports = { getMyCheckup };

// =============================================================
// END OF FILE: backend/src/controllers/securityCheckupController.js
// PROJECT: Rotavo Motors
// =============================================================