// =============================================================
// FILE: backend/src/controllers/notificationController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   In-app notification inbox for the signed-in user:
//     GET   /api/notifications            list (newest first)
//     GET   /api/notifications/unread-count
//     PATCH /api/notifications/:id/read   mark one as read
//     POST  /api/notifications/read-all   mark all as read
//
//   Every query is scoped to req.userId, so one user can never read
//   or change another user's notifications.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

const list = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = { user: req.userId };
  const unread = Array.isArray(req.query.unread) ? req.query.unread[0] : req.query.unread;
  if (unread === 'true') filter.readAt = null;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.userId, readAt: null }),
  ]);

  res.json({ ...paginatedResponse(items, total, p), unreadCount });
});

const unreadCount = asyncHandler(async (req, res) => {
  const count = await Notification.countDocuments({ user: req.userId, readAt: null });
  res.json({ count });
});

const markRead = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const doc = await Notification.findOneAndUpdate(
    { _id: id, user: req.userId, readAt: null },
    { $set: { readAt: new Date() } },
    { new: true }
  ).lean();

  if (!doc) {
    // Already read, or not yours: answer the same way for both.
    const exists = await Notification.exists({ _id: id, user: req.userId });
    if (!exists) throw ApiError.notFound('Notification not found');
  }
  res.json({ ok: true });
});

const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.userId, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
});

module.exports = { list, unreadCount, markRead, markAllRead };

// =============================================================
// END OF FILE: backend/src/controllers/notificationController.js
// =============================================================
