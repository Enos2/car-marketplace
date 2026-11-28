// =============================================================
// FILE: backend/src/controllers/blockController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Manage my block list, mounted under /api/messages/blocks.
//     GET    /api/messages/blocks          who I have blocked
//     POST   /api/messages/blocks/:userId  block someone
//     DELETE /api/messages/blocks/:userId  unblock
//   Blocking twice is fine (it stays blocked). At most 500 blocks per
//   user, so the list cannot grow without limit.
// =============================================================

'use strict';

const Block = require('../models/Block');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const svc = require('../services/blockService');

const MAX_BLOCKS = 500;

const listBlocks = asyncHandler(async (req, res) => {
  const rows = await Block.find({ blocker: req.userId })
    .sort({ createdAt: -1 })
    .limit(MAX_BLOCKS)
    .populate('blocked', 'name')
    .lean();
  res.json({
    data: rows
      .filter((r) => r.blocked)
      .map((r) => ({ userId: r.blocked._id, name: r.blocked.name, blockedAt: r.createdAt })),
  });
});

const blockUser = asyncHandler(async (req, res) => {
  const target = req.params.userId;
  svc.assertCanBlock(req.userId, target);
  const exists = await User.exists({ _id: target });
  if (!exists) throw ApiError.notFound('User not found');

  if ((await Block.countDocuments({ blocker: req.userId })) >= MAX_BLOCKS) {
    throw ApiError.badRequest(`You can block at most ${MAX_BLOCKS} people`);
  }
  // Upsert: blocking someone twice is not an error.
  await Block.updateOne({ blocker: req.userId, blocked: target }, { $setOnInsert: { blocker: req.userId, blocked: target } }, { upsert: true });
  res.status(201).json({ data: { userId: target, blocked: true } });
});

const unblockUser = asyncHandler(async (req, res) => {
  await Block.deleteOne({ blocker: req.userId, blocked: req.params.userId });
  res.json({ data: { userId: req.params.userId, blocked: false } });
});

module.exports = { listBlocks, blockUser, unblockUser, MAX_BLOCKS };

// =============================================================
// END OF FILE: backend/src/controllers/blockController.js
// PROJECT: Rotavo Motors
// =============================================================
