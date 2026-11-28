// =============================================================
// FILE: backend/src/services/reviewService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller review rules.
//     - cleanReview(input)          validates rating + comment
//     - hasInteraction(buyer, seller, models)
//                                   did this buyer really deal with this
//                                   seller? A completed viewing, or a
//                                   conversation in which the seller wrote
//     - summarize(rows)             average, count and star distribution
//     - displayName(name)           "Jane Wanjiru" -> "Jane W."
//   The database lookups take their models as arguments so they can be
//   tested without a database.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MAX_COMMENT = 1000;

function cleanReview(input) {
  const b = input && typeof input === 'object' ? input : {};
  const rating = Number(b.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw ApiError.badRequest('Rating must be a whole number from 1 to 5');
  }
  let comment = '';
  if (b.comment !== undefined && b.comment !== null) {
    if (typeof b.comment !== 'string') throw ApiError.badRequest('Comment must be text');
    // eslint-disable-next-line no-control-regex
    comment = b.comment.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (comment.length > MAX_COMMENT) throw ApiError.badRequest(`Comment must be at most ${MAX_COMMENT} characters`);
  }
  return { rating, comment };
}

function cleanReply(text) {
  if (typeof text !== 'string') throw ApiError.badRequest('Reply text is required');
  // eslint-disable-next-line no-control-regex
  const t = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (t.length < 1 || t.length > MAX_COMMENT) throw ApiError.badRequest(`Reply must be 1 to ${MAX_COMMENT} characters`);
  return t;
}

/**
 * @returns {Promise<'viewing'|'conversation'|null>} how the buyer qualifies, or null
 */
async function hasInteraction(buyerId, sellerId, { Viewing, Inquiry, Message }) {
  const viewing = await Viewing.exists({ buyer: buyerId, seller: sellerId, bookingStatus: 'completed' });
  if (viewing) return 'viewing';

  const threads = await Inquiry.find({ buyer: buyerId, seller: sellerId }).select('_id').limit(50).lean();
  if (threads.length) {
    const replied = await Message.exists({ inquiry: { $in: threads.map((t) => t._id) }, senderRole: 'seller' });
    if (replied) return 'conversation';
  }
  return null;
}

function summarize(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  let count = 0;
  for (const r of list) {
    const n = Number(r && r.rating);
    if (Number.isInteger(n) && n >= 1 && n <= 5) {
      distribution[n] += 1;
      sum += n;
      count += 1;
    }
  }
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, distribution };
}

function displayName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Buyer';
  const first = parts[0];
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
}

module.exports = { MAX_COMMENT, cleanReview, cleanReply, hasInteraction, summarize, displayName };

// =============================================================
// END OF FILE: backend/src/services/reviewService.js
// PROJECT: Rotavo Motors
// =============================================================
