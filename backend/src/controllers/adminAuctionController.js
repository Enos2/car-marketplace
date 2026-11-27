// =============================================================
// FILE: backend/src/controllers/adminAuctionController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin moderation of auctions for Rotavo Motors. Every decision
//   is audited and the seller is notified.
//
//   Allowed transitions (anything else is refused with 409):
//     approve : pending            -> live
//     reject  : pending            -> rejected   (reason required)
//     cancel  : pending | live     -> cancelled  (reason required)
//     settle  : ended              -> settled
//
//   Approving checks that the auction has not already run out of
//   time and that its vehicle is still published.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Auction = require('../models/Auction');
const Vehicle = require('../models/Vehicle');
const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { notify } = require('../services/notificationService');

const TRANSITIONS = {
  approve: { from: ['pending'], to: 'live' },
  reject: { from: ['pending'], to: 'rejected' },
  cancel: { from: ['pending', 'live'], to: 'cancelled' },
  settle: { from: ['ended'], to: 'settled' },
};

async function writeAudit(req, action, auctionId, metadata = {}) {
  await AuditLog.create({
    actor: req.userId,
    action,
    targetType: 'auction',
    targetId: auctionId,
    metadata,
    ip: req.ip || '',
    userAgent: (req.get('user-agent') || '').slice(0, 300),
  });
}

const listAuctions = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = {};
  const status = Array.isArray(req.query.status) ? req.query.status[0] : req.query.status;
  if (typeof status === 'string' && status) filter.status = status;

  const [items, total] = await Promise.all([
    Auction.find(filter)
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('seller', 'name email')
      .populate('vehicle', 'make model year')
      .lean(),
    Auction.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items, total, p));
});

const moderateAuction = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';

  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const rule = TRANSITIONS[action];
  if (!rule) throw ApiError.badRequest('Unknown action');
  if (['reject', 'cancel'].includes(action) && reason.length < 5) {
    throw ApiError.badRequest('A reason of at least 5 characters is required');
  }

  const auction = await Auction.findById(id);
  if (!auction) throw ApiError.notFound('Auction not found');

  if (!rule.from.includes(auction.status)) {
    throw ApiError.conflict(
      `A ${auction.status} auction cannot be "${action}"d. Refresh the page and check its current state.`
    );
  }

  if (action === 'approve') {
    if (auction.endsAt <= new Date()) {
      throw ApiError.badRequest('This auction has already passed its end time');
    }
    const vehicle = await Vehicle.findOne({ _id: auction.vehicle, status: 'published' }).select('_id');
    if (!vehicle) {
      throw ApiError.badRequest('The vehicle for this auction is no longer published');
    }
  }

  const previous = auction.status;
  auction.status = rule.to;
  if (action === 'settle') auction.settledAt = new Date();
  auction.moderation = {
    reviewedBy: req.userId,
    reviewedAt: new Date(),
    reason,
  };

  // Compare-and-set so two admins cannot apply conflicting decisions.
  const update = { status: auction.status, moderation: auction.moderation };
  if (action === 'settle') update.settledAt = auction.settledAt;
  const saved = await Auction.findOneAndUpdate(
    { _id: auction._id, status: previous },
    { $set: update },
    { new: true }
  );
  if (!saved) {
    throw ApiError.conflict('Another administrator already changed this auction. Refresh and try again.');
  }

  await writeAudit(req, `auction.${action}`, saved._id, { reason, from: previous, to: saved.status });

  const messages = {
    approve: ['auction.approved', 'Your auction is approved', `"${saved.title}" is approved and open for bids.`],
    reject: ['auction.rejected', 'Your auction was not approved', `"${saved.title}" was not approved. Reason: ${reason}`],
    cancel: ['auction.rejected', 'Your auction was cancelled', `"${saved.title}" was cancelled. Reason: ${reason}`],
  };
  if (messages[action]) {
    const [type, title, body] = messages[action];
    notify(saved.seller, { type, title, body, link: `/auctions/${saved._id}` });
  }

  res.json({ data: saved });
});

module.exports = { listAuctions, moderateAuction, TRANSITIONS };

// =============================================================
// END OF FILE: backend/src/controllers/adminAuctionController.js
// =============================================================
