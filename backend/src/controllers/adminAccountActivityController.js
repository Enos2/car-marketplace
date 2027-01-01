// =============================================================
// FILE: backend/src/controllers/adminAccountActivityController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/admin/users/:id/activity
//   One account's recent security events and yes/no security facts for an
//   administrator who is looking into a reported break-in (see
//   services/adminAccountActivity.js for exactly what is and is not shown).
//   Every look is written to the audit log as user.activity.viewed, so there
//   is a record of which administrator looked at whose activity. Administrators
//   may look at any account, including another administrator's, but not their
//   own (they have the account security page for that).
// =============================================================

'use strict';

const mongoose = require('mongoose');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const audit = require('../services/auditService');
const { ACTIONS } = require('../services/accountActivity');
const { ADMIN_ACTIONS, LIMIT, buildAccountView } = require('../services/adminAccountActivity');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

const getUserActivity = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  if (String(id) === String(req.userId)) throw ApiError.badRequest('Use your own account security page for your own activity');

  const user = await User.findById(id).select('role status lockedUntil emailVerifiedAt mfa.enabled').lean();
  if (!user) throw ApiError.notFound('User not found');

  const [ownRows, adminRows] = await Promise.all([
    AuditLog.find({ actor: id, action: { $in: ACTIONS } }).sort({ createdAt: -1 }).limit(LIMIT).select('action createdAt ip userAgent').lean(),
    AuditLog.find({ targetId: id, action: { $in: ADMIN_ACTIONS } }).sort({ createdAt: -1 }).limit(LIMIT).select('action createdAt').lean(),
  ]);

  await audit.record(req, { actor: req.userId, action: 'user.activity.viewed', targetType: 'user', targetId: id, metadata: {} });
  res.json({ data: buildAccountView(user, ownRows, adminRows) });
});

module.exports = { getUserActivity };

// =============================================================
// END OF FILE: backend/src/controllers/adminAccountActivityController.js
// PROJECT: Rotavo Motors
// =============================================================