// =============================================================
// FILE: backend/src/controllers/reviewController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller reviews, mounted at /api/reviews (plus one admin action).
//     GET    /api/reviews/seller/:sellerId   public list + rating summary
//     GET    /api/reviews/seller/:sellerId/mine   my review of this seller
//                                    (or null) and whether I may write one
//     POST   /api/reviews/seller/:sellerId   write a review (signed in)
//     PATCH  /api/reviews/:id                edit my review
//     DELETE /api/reviews/:id                delete my review
//     POST   /api/reviews/:id/reply          seller's one public reply (the buyer is
//                                    told about the first reply, with a notice they
//                                    can switch off: type review.reply)
//     GET    /api/admin/reviews              admin: list for moderation
//     PATCH  /api/admin/reviews/:id          admin: remove | restore
//
//   Who can review: only a buyer who completed a viewing with the
//   seller, or had a conversation in which the seller wrote back. You
//   cannot review yourself and can review each seller once.
//   Reviewers appear as "Jane W." only.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Review = require('../models/Review');
const User = require('../models/User');
const Viewing = require('../models/Viewing');
const Inquiry = require('../models/Inquiry');
const Message = require('../models/Message');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { notify } = require('../services/notificationService');
const audit = require('../services/auditService');
const svc = require('../services/reviewService');

function shape(r) {
  return {
    id: r._id,
    rating: r.rating,
    comment: r.comment,
    reviewerName: svc.displayName(r.buyer && r.buyer.name),
    verifiedBy: r.verifiedBy,
    createdAt: r.createdAt,
    sellerReply: r.sellerReply || '',
    repliedAt: r.repliedAt,
  };
}

async function sellerSummary(sellerId) {
  const rows = await Review.aggregate([
    { $match: { seller: new mongoose.Types.ObjectId(String(sellerId)), status: 'published' } },
    { $group: { _id: '$rating', n: { $sum: 1 } } },
  ]);
  return svc.summarize(rows.flatMap((r) => Array.from({ length: r.n }, () => ({ rating: r._id }))));
}

const listSellerReviews = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = { seller: req.params.sellerId, status: 'published' };
  const [items, total, summary] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('buyer', 'name').lean(),
    Review.countDocuments(filter),
    sellerSummary(req.params.sellerId),
  ]);
  res.json({ ...paginatedResponse(items.map(shape), total, p), summary });
});

// GET /api/reviews/seller/:sellerId/mine  (signed in)
// Lets the page show "your review" with Edit and Delete after a reload, and
// decide whether to show the write form at all.
const getMyReview = asyncHandler(async (req, res) => {
  const sellerId = req.params.sellerId;
  const review = await Review.findOne({ seller: sellerId, buyer: req.userId }).lean();
  const eligibleVia =
    String(sellerId) === String(req.userId)
      ? null
      : await svc.hasInteraction(req.userId, sellerId, { Viewing, Inquiry, Message });
  res.json({
    data: review
      ? { id: review._id, rating: review.rating, comment: review.comment, status: review.status, createdAt: review.createdAt }
      : null,
    eligible: !!eligibleVia,
    eligibleVia,
  });
});

const createReview = asyncHandler(async (req, res) => {
  const sellerId = req.params.sellerId;
  if (String(sellerId) === String(req.userId)) throw ApiError.badRequest('You cannot review yourself');
  const seller = await User.findOne({ _id: sellerId, role: 'seller' }).select('_id').lean();
  if (!seller) throw ApiError.notFound('Seller not found');

  const { rating, comment } = svc.cleanReview(req.body);
  const verifiedBy = await svc.hasInteraction(req.userId, sellerId, { Viewing, Inquiry, Message });
  if (!verifiedBy) {
    throw new ApiError(403, 'You can review a seller after a completed viewing or a conversation with them.', undefined, 'NOT_ELIGIBLE');
  }

  let review;
  try {
    review = await Review.create({ seller: sellerId, buyer: req.userId, rating, comment, verifiedBy });
  } catch (err) {
    if (err && err.code === 11000) {
      throw ApiError.conflict('You have already reviewed this seller. Edit your review instead.').withCode('ALREADY_REVIEWED');
    }
    throw err;
  }

  notify(sellerId, {
    type: 'review.new',
    title: `New ${rating}-star review`,
    body: comment ? comment.slice(0, 120) : 'A buyer rated you.',
    link: '/seller/reviews',
  }).catch(() => {});

  res.status(201).json({ data: { id: review._id, rating, comment, verifiedBy } });
});

async function ownReview(req) {
  const review = await Review.findOne({ _id: req.params.id, buyer: req.userId });
  if (!review) throw ApiError.notFound('Review not found');
  return review;
}

const updateReview = asyncHandler(async (req, res) => {
  const review = await ownReview(req);
  if (review.status === 'removed') throw ApiError.conflict('This review was removed by a moderator');
  const { rating, comment } = svc.cleanReview(req.body);
  review.rating = rating;
  review.comment = comment;
  await review.save();
  res.json({ data: { id: review._id, rating, comment } });
});

const deleteReview = asyncHandler(async (req, res) => {
  const review = await ownReview(req);
  await review.deleteOne();
  res.json({ data: { id: req.params.id, deleted: true } });
});

const replyToReview = asyncHandler(async (req, res) => {
  const review = await Review.findOne({ _id: req.params.id, seller: req.userId, status: 'published' });
  if (!review) throw ApiError.notFound('Review not found');
  const firstReply = !review.repliedAt;
  review.sellerReply = svc.cleanReply(req.body.reply);
  review.repliedAt = new Date();
  await review.save();
  // Tell the buyer about the FIRST reply only, so editing a reply can never spam them.
  if (firstReply && review.buyer) {
    notify(review.buyer, {
      type: 'review.reply',
      title: 'The seller replied to your review',
      body: 'A seller you rated has answered your review. You can read it on their page.',
      link: `/sellers/${review.seller}`,
    }).catch(() => {});
  }
  res.json({ data: { id: review._id, sellerReply: review.sellerReply, repliedAt: review.repliedAt } });
});

// Admin: hide or restore a review. Needs a written reason.
const moderateReview = asyncHandler(async (req, res) => {
  const { action } = req.body;
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (!['remove', 'restore'].includes(action)) throw ApiError.badRequest('Action must be remove or restore');
  if (reason.length < 5) throw ApiError.badRequest('A reason of at least 5 characters is required');

  const to = action === 'remove' ? 'removed' : 'published';
  const from = action === 'remove' ? 'published' : 'removed';
  const review = await Review.findOneAndUpdate(
    { _id: req.params.id, status: from },
    { $set: { status: to, removal: action === 'remove' ? { by: req.userId, at: new Date(), reason } : { by: null, at: null, reason: '' } } },
    { new: true }
  );
  if (!review) throw ApiError.conflict(`This review cannot be ${action}d (already ${from === 'published' ? 'removed' : 'published'} or missing)`);

  await audit.record(req, { actor: req.userId, action: `review.${action}`, targetType: 'review', targetId: review._id, metadata: { reason, seller: review.seller } });
  res.json({ data: { id: review._id, status: review.status } });
});

// Admin: list reviews so they can be moderated. GET /api/admin/reviews?status=published|removed
const listReviewsForAdmin = asyncHandler(async (req, res) => {
  const status = ['published', 'removed'].includes(req.query.status) ? req.query.status : 'published';
  const p = parsePagination(req.query);
  const [items, total] = await Promise.all([
    Review.find({ status })
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('seller', 'name')
      .populate('buyer', 'name')
      .lean(),
    Review.countDocuments({ status }),
  ]);
  const data = items.map((r) => ({
    id: r._id,
    status: r.status,
    rating: r.rating,
    comment: r.comment,
    verifiedBy: r.verifiedBy,
    sellerReply: r.sellerReply,
    seller: r.seller ? { id: r.seller._id, name: r.seller.name } : null,
    buyer: r.buyer ? { id: r.buyer._id, name: r.buyer.name } : null,
    createdAt: r.createdAt,
    removalReason: r.removal && r.removal.reason ? r.removal.reason : '',
  }));
  res.json(paginatedResponse(data, total, p));
});

module.exports = {
  listReviewsForAdmin,
  listSellerReviews, getMyReview, createReview, updateReview, deleteReview, replyToReview, moderateReview, sellerSummary,
};

// =============================================================
// END OF FILE: backend/src/controllers/reviewController.js
// PROJECT: Rotavo Motors
// =============================================================