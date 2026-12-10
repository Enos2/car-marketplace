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
//   - A signed-in person who already has an open report on the same target
//     gets that report back instead of a second one (no stacking).
//   - After a report about a LIVE listing, the rules in
//     services/reportHoldRules.js decide whether enough different trusted
//     people have reported it. If so it goes back to "pending" for a
//     moderator, the seller is told and the audit log records it. This is
//     best-effort: a failure here never fails the report.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Report = require('../models/Report');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const Message = require('../models/Message');
const Inquiry = require('../models/Inquiry');
const holdRules = require('../services/reportHoldRules');
const { notify } = require('../services/notificationService');
const audit = require('../services/auditService');
const logger = require('../utils/logger');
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

/** Hold a live listing for review when enough trusted people reported it. Never throws. */
async function maybeHoldListing(req, vehicleId) {
  try {
    const vehicle = await Vehicle.findById(vehicleId).select('seller status publishedAt year make model').lean();
    if (!vehicle || vehicle.status !== 'published') return false;
    const reports = await Report.find({
      targetType: 'vehicle', targetId: vehicleId, status: { $in: ['open', 'reviewing'] }, reportedBy: { $ne: null },
    }).select('reportedBy reason createdAt').lean();
    const ids = [...new Set(reports.map((r) => String(r.reportedBy)))];
    const users = await User.find({ _id: { $in: ids } }).select('status emailVerifiedAt createdAt').lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    const { hold, count } = holdRules.evaluate(vehicle, reports, byId);
    if (!hold) return false;

    const held = await Vehicle.findOneAndUpdate(
      { _id: vehicleId, status: 'published' },
      { $set: { status: 'pending', featured: false, 'moderation.reason': 'Held automatically after several reports' } }
    );
    if (!held) return false;
    await audit.record(req, {
      actor: null, action: 'listing.auto_hold', targetType: 'vehicle', targetId: vehicleId, metadata: { reporters: count },
    });
    await notify(vehicle.seller, {
      type: 'system',
      title: 'Your listing is paused for review',
      body: `${vehicle.year} ${vehicle.make} ${vehicle.model} was reported by several buyers, so a moderator will check it before it goes back online.`,
      link: '/seller/listings',
    });
    return true;
  } catch (err) {
    logger.error('Auto-hold check failed', { reason: err.message });
    return false;
  }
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

  // The same signed-in person cannot stack reports on one target.
  if (req.userId) {
    const existing = await Report.findOne({
      targetType, targetId, reportedBy: req.userId, status: { $in: ['open', 'reviewing'] },
    }).select('targetType targetId reason status').lean();
    if (existing) {
      return res.status(200).json({
        data: { _id: existing._id, targetType: existing.targetType, targetId: existing.targetId, reason: existing.reason, status: existing.status },
      });
    }
  }

  const report = await Report.create({
    targetType,
    targetId,
    reportedBy: req.userId || null,
    reason,
    details: details || '',
    ...(evidence ? { evidence } : {}),
  });

  if (targetType === 'vehicle' && req.userId) await maybeHoldListing(req, targetId);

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

module.exports = { createReport, _internal: { maybeHoldListing } };

// =============================================================
// END OF FILE: backend/src/controllers/reportController.js
// =============================================================