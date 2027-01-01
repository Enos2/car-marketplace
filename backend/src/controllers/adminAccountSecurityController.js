// =============================================================
// FILE: backend/src/controllers/adminAccountSecurityController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Two administrator tools for an account that may be in danger, for when
//   suspending is too much:
//     POST /api/admin/users/:id/sign-out  { reason }
//        Ends every session of the account right now (access tokens stop
//        working and every refresh token is revoked). The owner can sign in
//        again with the password. Use it when a stolen session is suspected.
//     POST /api/admin/users/:id/unlock    { reason }
//        Clears the sign-in lockout (failed-attempt counter and lock time),
//        for an owner who was locked out by someone guessing the password.
//   Both need a written reason of 5 to 300 characters, refuse your own
//   account, refuse accounts the owner closed, and write an audit entry
//   (user.signout, user.unlock) with the reason. The reason is never shown to
//   the account owner. Only yes/no facts are returned, never account data.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const User = require('../models/User');
const sessions = require('../services/sessionService');
const audit = require('../services/auditService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

/** Shared checks: valid id, not yourself, a real reason, an account that still exists. */
async function loadTarget(req) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  if (String(id) === String(req.userId)) throw ApiError.badRequest('Use the normal sign-out for your own account');
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 300) throw ApiError.badRequest('A reason of 5 to 300 characters is required');
  const user = await User.findById(id).select('status lockedUntil failedLoginAttempts').lean();
  if (!user) throw ApiError.notFound('User not found');
  if (user.status === 'deleted') throw ApiError.conflict('This account was closed by its owner and cannot be changed');
  return { id, reason, user };
}

const signOutEverywhere = asyncHandler(async (req, res) => {
  const { id, reason } = await loadTarget(req);
  await User.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } });
  await sessions.revokeAllForUser(id, 'admin');
  await audit.record(req, { actor: req.userId, action: 'user.signout', targetType: 'user', targetId: id, metadata: { reason } });
  res.json({ data: { signedOut: true } });
});

const unlockAccount = asyncHandler(async (req, res) => {
  const { id, reason, user } = await loadTarget(req);
  const wasLocked = !!(user.lockedUntil && new Date(user.lockedUntil) > new Date()) || (user.failedLoginAttempts || 0) > 0;
  await User.updateOne({ _id: id }, { $set: { failedLoginAttempts: 0, lockedUntil: null, lastFailedAt: null } });
  await audit.record(req, { actor: req.userId, action: 'user.unlock', targetType: 'user', targetId: id, metadata: { reason, wasLocked } });
  res.json({ data: { unlocked: true, wasLocked } });
});

module.exports = { signOutEverywhere, unlockAccount };

// =============================================================
// END OF FILE: backend/src/controllers/adminAccountSecurityController.js
// PROJECT: Rotavo Motors
// =============================================================