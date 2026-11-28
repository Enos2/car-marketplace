// =============================================================
// FILE: backend/src/controllers/reportController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer-facing report creation (spec §5, §20). Admins already
//   have list + resolve endpoints in adminController.js; this
//   only adds the create endpoint that ordinary users hit.
//
// Notes:
//   - Reports are anonymous-friendly: a signed-in buyer's user
//     id is recorded, but the endpoint doesn't require auth so
//     a guest can flag a fraudulent listing too.
//   - Rate-limited at the route level.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Report = require('../models/Report');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const Message = require('../models/Message');
const Inquiry = require('../models/Inquiry');
const { roleIn } = require('../services/messageService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

/**
 * A message can only be reported by the OTHER person in its conversation,
 * so nobody can report (or even probe for) messages they cannot read.
 * Returns a copy of the text to keep as evidence.
 */
async function messageEvidence(messageId, userId) {
  const msg = await Message.findById(messageId).lean();
  const inquiry = msg && (await Inquiry.findById(msg.inquiry).select('buyer seller').lean());
  const role = inquiry && roleIn(inquiry, userId);
  if (!msg || !role || String(msg.sender) === String(userId)) throw ApiError.notFound('Message not found');
  return { body: msg.body, sender: msg.sender, inquiry: msg.inquiry };
}

const createReport = asyncHandler(async (req, res) => {
  const { targetType, targetId, reason, details } = req.body;

  if (!['vehicle', 'user', 'message'].includes(targetType)) {
    throw ApiError.badRequest('targetType must be vehicle, user or message');
  }
  if (!mongoose.Types.ObjectId.isValid(targetId)) {
    throw ApiError.badRequest('Invalid targetId');
  }

  let evidence;
  // Verify the target exists before recording a report against it.
  if (targetType === 'message') {
    if (!req.userId) throw ApiError.unauthorized('Sign in to report a message');
    evidence = await messageEvidence(targetId, req.userId);
  } else if (targetType === 'vehicle') {
    const exists = await Vehicle.exists({ _id: targetId });
    if (!exists) throw ApiError.notFound('Vehicle not found');
  } else {
    const exists = await User.exists({ _id: targetId });
    if (!exists) throw ApiError.notFound('User not found');
  }

  const report = await Report.create({
    targetType,
    targetId,
    reportedBy: req.userId || null,
    reason,
    details: details || '',
    ...(evidence ? { evidence } : {}),
  });

  res.status(201).json({
    data: {
      _id: report._id,
      targetType: report.targetType,
      targetId: report.targetId,
      reason: report.reason,
      status: report.status,
    },
  });
});

module.exports = { createReport };

// =============================================================
// END OF FILE: backend/src/controllers/reportController.js
// =============================================================