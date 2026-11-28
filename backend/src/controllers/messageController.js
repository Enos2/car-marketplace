// =============================================================
// FILE: backend/src/controllers/messageController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer/seller conversations, mounted at /api/messages. Every route
//   needs a signed-in user, and a user only ever sees conversations
//   they are part of.
//     GET  /api/messages/threads        my conversations + unread counts
//     GET  /api/messages/unread-count   total unread (for a badge)
//     GET  /api/messages/threads/:id    one conversation (marks as read)
//     POST /api/messages/threads/:id    send a message
//   The thread id is the enquiry id.
//
//   What each side can see: the buyer sees the seller's public name;
//   the seller sees what the buyer typed on the enquiry. Buyer email
//   and phone are NOT sent to the buyer's own thread view of the
//   seller, and the seller's email is never shown.
//
//   A seller's first reply moves the enquiry from "new" to
//   "contacted" and records the first-response time used in seller
//   stats.
// =============================================================

'use strict';

const Inquiry = require('../models/Inquiry');
const Message = require('../models/Message');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { notify } = require('../services/notificationService');
const { hasScamWording } = require('../services/listingRiskService');
const svc = require('../services/messageService');
const blocks = require('../services/blockService');

function vehicleLabel(v) {
  return v ? [v.year, v.make, v.model].filter(Boolean).join(' ') : '';
}

function shapeMessage(m, myId) {
  return {
    id: m._id,
    body: m.body,
    senderRole: m.senderRole,
    mine: String(m.sender) === String(myId),
    createdAt: m.createdAt,
    readAt: m.readAt,
    // Shown only to the receiver
    warning: m.flaggedScam && String(m.sender) !== String(myId) ? 'scam' : null,
  };
}

const listThreads = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = { $or: [{ buyer: req.userId }, { seller: req.userId }] };

  const [items, total] = await Promise.all([
    Inquiry.find(filter)
      .sort({ lastMessageAt: -1, createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('vehicle', 'make model year')
      .populate('seller', 'name')
      .select('vehicle seller buyer name status message createdAt lastMessageAt')
      .lean(),
    Inquiry.countDocuments(filter),
  ]);

  const ids = items.map((i) => i._id);
  const [unread, last] = await Promise.all([
    Message.aggregate([
      { $match: { inquiry: { $in: ids }, readAt: null, sender: { $ne: req.user._id } } },
      { $group: { _id: '$inquiry', n: { $sum: 1 } } },
    ]),
    Message.aggregate([
      { $match: { inquiry: { $in: ids } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$inquiry', body: { $first: '$body' }, at: { $first: '$createdAt' } } },
    ]),
  ]);
  const unreadBy = new Map(unread.map((u) => [String(u._id), u.n]));
  const lastBy = new Map(last.map((l) => [String(l._id), l]));

  const data = items.map((i) => {
    const role = svc.roleIn({ seller: i.seller && i.seller._id, buyer: i.buyer }, req.userId);
    const l = lastBy.get(String(i._id));
    return {
      id: i._id,
      role,
      vehicle: vehicleLabel(i.vehicle),
      vehicleId: i.vehicle && i.vehicle._id,
      counterpart: role === 'seller' ? i.name : (i.seller && i.seller.name) || 'Seller',
      status: i.status,
      canReply: !!i.buyer && i.status !== 'closed',
      preview: (l ? l.body : i.message).slice(0, 120),
      lastActivityAt: l ? l.at : i.createdAt,
      unread: unreadBy.get(String(i._id)) || 0,
    };
  });

  res.json(paginatedResponse(data, total, p));
});

const unreadCount = asyncHandler(async (req, res) => {
  const mine = await Inquiry.find({ $or: [{ buyer: req.userId }, { seller: req.userId }] })
    .select('_id').limit(2000).lean();
  const n = mine.length
    ? await Message.countDocuments({ inquiry: { $in: mine.map((i) => i._id) }, readAt: null, sender: { $ne: req.user._id } })
    : 0;
  res.json({ data: { unread: n } });
});

async function loadThread(req) {
  const inquiry = await Inquiry.findById(req.params.id)
    .populate('vehicle', 'make model year')
    .populate('seller', 'name');
  if (!inquiry) throw ApiError.notFound('Conversation not found');
  const sellerId = inquiry.seller && inquiry.seller._id ? inquiry.seller._id : inquiry.seller;
  const role = svc.assertParticipant({ seller: sellerId, buyer: inquiry.buyer }, req.userId);
  return { inquiry, role, sellerId };
}

const getThread = asyncHandler(async (req, res) => {
  const { inquiry, role } = await loadThread(req);
  const p = parsePagination({ ...req.query, limit: req.query.limit || 50 });

  const [messages, total] = await Promise.all([
    Message.find({ inquiry: inquiry._id }).sort({ createdAt: 1 }).skip(p.skip).limit(p.limit).lean(),
    Message.countDocuments({ inquiry: inquiry._id }),
  ]);

  const block = await blocks.blockState(req.userId, role === 'seller' ? inquiry.buyer : (inquiry.seller && inquiry.seller._id) || inquiry.seller);

  // Opening the conversation marks the other person's messages as read.
  await Message.updateMany(
    { inquiry: inquiry._id, sender: { $ne: req.user._id }, readAt: null },
    { $set: { readAt: new Date() } }
  );

  res.json({
    ...paginatedResponse(messages.map((m) => shapeMessage(m, req.userId)), total, p),
    thread: {
      id: inquiry._id,
      role,
      vehicle: vehicleLabel(inquiry.vehicle),
      vehicleId: inquiry.vehicle && inquiry.vehicle._id,
      counterpart: role === 'seller' ? inquiry.name : (inquiry.seller && inquiry.seller.name) || 'Seller',
      counterpartId: role === 'seller' ? inquiry.buyer || null : (inquiry.seller && inquiry.seller._id) || null,
      status: inquiry.status,
      canReply: !!inquiry.buyer && inquiry.status !== 'closed' && !block.byMe,
      blockedByMe: block.byMe,
      firstMessage: { body: inquiry.message, createdAt: inquiry.createdAt, senderRole: 'buyer' },
    },
  });
});

const postMessage = asyncHandler(async (req, res) => {
  const { inquiry, role, sellerId } = await loadThread(req);
  const text = svc.cleanBody(req.body.body);
  svc.assertCanPost(inquiry);
  const otherId = role === 'seller' ? inquiry.buyer : sellerId;
  await blocks.assertNotBlocked(req.userId, otherId);

  const message = await Message.create({
    inquiry: inquiry._id,
    sender: req.userId,
    senderRole: role,
    body: text,
    flaggedScam: hasScamWording(text),
  });

  const now = new Date();
  await Inquiry.updateOne({ _id: inquiry._id }, { $set: { lastMessageAt: now } });
  if (role === 'seller') {
    // The first reply counts as the first response. The filter makes
    // this happen once even if two replies arrive together.
    await Inquiry.updateOne(
      { _id: inquiry._id, status: 'new' },
      { $set: { status: 'contacted', firstRespondedAt: now } }
    );
  }

  notify(otherId, {
    type: 'message.new',
    title: 'New message',
    body: `About ${vehicleLabel(inquiry.vehicle) || 'a vehicle'}: ${text.slice(0, 120)}`,
    link: `/messages/${inquiry._id}`,
  }).catch(() => {});

  res.status(201).json({ data: shapeMessage(message.toObject(), req.userId) });
});

module.exports = { listThreads, unreadCount, getThread, postMessage, _internal: { shapeMessage, vehicleLabel } };

// =============================================================
// END OF FILE: backend/src/controllers/messageController.js
// PROJECT: Rotavo Motors
// =============================================================
