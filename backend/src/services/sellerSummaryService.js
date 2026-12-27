// =============================================================
// FILE: backend/src/services/sellerSummaryService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Reads the counts for one seller's dashboard summary and returns
//     { attention: [...], week: {...}, promotions: {...}, spend: {...} }
//   The models are passed in, so it is tested with fakes (no database).
//
//   viewingsToRecord  confirmed viewings that already started and have no
//               outcome yet (only when the Viewing model is passed in)
//   expiringOffers    pending offers that run out within the next 24 hours (a count only)
//   staleReserved     cars reserved for more than 14 days (a reserved car never
//               expires, so it could stay hidden from search forever)
//   unreadMessages    conversations (not messages) where a buyer wrote more than 24 hours ago
//               in the last 30 days and the seller has not opened it yet (only when the
//               Message model is passed in; counts only, never the text)
//   quietListings     published listings online for over 7 days with 2 views or fewer
//               (a hint to check photos and price; counts only)
//   auctionsNoBids    this seller's live auctions that started over 24 hours ago and have no bid
//               (only when the Auction model is passed in; a count only)
//   auctionsPending   this seller's auctions waiting for approval for over a day
//               (only when the Auction model is passed in; a count only)
//   fewPhotos         published listings with fewer than 5 photos (counts only)
//   unrepliedReviews  published reviews from the last 30 days the seller has not
//               answered (only when the Review model is passed in)
//   attention   the ordered "needs your attention" list
//               (services/sellerSummaryRules.js)
//   week        what happened in the last 7 days: new enquiries, new
//               offers, listings sold
//   promotions  running promotions and how many days the soonest one has
//   spend       promotion money paid in the last 30 days and in total
//               (KES, from paid payments that were not refunded)
//
//   Every query is limited to this seller. Nothing about buyers is
//   returned, only counts.
// =============================================================

'use strict';

const rules = require('./sellerSummaryRules');
const { startInstant } = require('./viewingReminders');

const DAY = 86400000;

/**
 * @param {{ Vehicle: object, Inquiry: object, Offer: object, Payment: object, Viewing?: object, Review?: object, Message?: object, Auction?: object,
 *           sellerId: any, now?: Date, offsetMinutes?: number }} p
 */
async function buildSummary({ Vehicle, Inquiry, Offer, Payment, Viewing, Review, Message, sellerId, Auction, now = new Date(), offsetMinutes = 180 }) {
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const monthAgo = new Date(now.getTime() - 30 * DAY);
  const in7 = new Date(now.getTime() + 7 * DAY);
  const in3 = new Date(now.getTime() + 3 * DAY);
  const in24h = new Date(now.getTime() + DAY);
  const reservedBefore = new Date(now.getTime() - 14 * DAY);

  const [
    pendingOffers, expiringOffers, dueFollowUps, newEnquiries, expiringListings, rejectedListings, draftListings,
    endingPromotions, staleReserved, quietListings, fewPhotos, refundsDue, enquiriesWeek, offersWeek, soldWeek, running, soonest, paidRows,
  ] = await Promise.all([
    Offer.countDocuments({ seller: sellerId, status: 'pending', expiresAt: { $gt: now } }),
    Offer.countDocuments({ seller: sellerId, status: 'pending', expiresAt: { $gt: now, $lte: in24h } }),
    Inquiry.countDocuments({ seller: sellerId, status: { $ne: 'closed' }, followUpAt: { $lte: now } }),
    Inquiry.countDocuments({ seller: sellerId, status: 'new' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', expiresAt: { $gt: now, $lte: in7 } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'rejected' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'draft' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', promotedUntil: { $gt: now, $lte: in3 } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'reserved', reservedAt: { $lte: reservedBefore } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', publishedAt: { $lte: weekAgo }, 'stats.views': { $lte: 2 } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', 'images.4': { $exists: false } }),
    Payment.countDocuments({ user: sellerId, status: 'paid', activation: 'not_applied', refundedAt: null }),
    Inquiry.countDocuments({ seller: sellerId, createdAt: { $gte: weekAgo } }),
    Offer.countDocuments({ seller: sellerId, createdAt: { $gte: weekAgo } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'sold', soldAt: { $gte: weekAgo } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', promotedUntil: { $gt: now } }),
    Vehicle.find({ seller: sellerId, status: 'published', promotedUntil: { $gt: now } })
      .sort({ promotedUntil: 1 }).limit(1).select('promotedUntil').lean(),
    Payment.find({ user: sellerId, status: 'paid', refundedAt: null }).select('amountMinor paidAt').limit(1000).lean(),
  ]);

  // Viewings that already started but have no outcome. The date is a day string,
  // so the query takes today and earlier and the exact start time is checked here.
  let viewingsToRecord = 0;
  if (Viewing) {
    const today = new Date(now.getTime() + offsetMinutes * 60000).toISOString().slice(0, 10);
    const rows = await Viewing.find({ seller: sellerId, bookingStatus: { $in: ['confirmed', 'rescheduled'] }, date: { $lte: today } })
      .select('date startTime').limit(200).lean();
    viewingsToRecord = (rows || []).filter((v) => {
      const start = startInstant(v, offsetMinutes);
      return start && start.getTime() <= now.getTime();
    }).length;
  }

  // Reviews from the last 30 days that still have no reply from the seller.
  const unrepliedReviews = Review
    ? await Review.countDocuments({ seller: sellerId, status: 'published', repliedAt: null, createdAt: { $gte: monthAgo } })
    : 0;

  // Live auctions that started over 24 hours ago and still have no bid.
  const auctionsNoBids = Auction
    ? await Auction.countDocuments({ seller: sellerId, status: 'live', bidCount: 0, startsAt: { $lte: new Date(now.getTime() - DAY) } })
    : 0;

  // Auctions submitted for approval that have waited over 24 hours.
  const auctionsPending = Auction
    ? await Auction.countDocuments({ seller: sellerId, status: 'pending', updatedAt: { $lte: new Date(now.getTime() - DAY) } })
    : 0;

  // Conversations where a buyer's message has sat unread for over 24 hours (last 30 days).
  let unreadMessages = 0;
  if (Message) {
    const mine = await Inquiry.find({ seller: sellerId }).select('_id').limit(2000).lean();
    if (mine && mine.length) {
      const convos = await Message.distinct('inquiry', {
        inquiry: { $in: mine.map((i) => i._id) },
        senderRole: 'buyer',
        readAt: null,
        createdAt: { $gte: monthAgo, $lte: new Date(now.getTime() - DAY) },
      });
      unreadMessages = (convos || []).length;
    }
  }

  let last30 = 0;
  let total = 0;
  for (const p of paidRows || []) {
    const kes = Math.round((Number(p.amountMinor) || 0) / 100);
    total += kes;
    if (p.paidAt && new Date(p.paidAt) >= monthAgo) last30 += kes;
  }

  const first = Array.isArray(soonest) && soonest[0] ? soonest[0].promotedUntil : null;
  return {
    attention: rules.buildAttention({
      refundsDue, pendingOffers, expiringOffers, dueFollowUps, newEnquiries, unreadMessages, viewingsToRecord, staleReserved, quietListings, fewPhotos, auctionsNoBids, auctionsPending, unrepliedReviews, expiringListings, rejectedListings, draftListings, endingPromotions,
    }),
    week: { enquiries: enquiriesWeek, offers: offersWeek, sold: soldWeek },
    promotions: {
      running,
      soonestEndsInDays: first ? Math.max(0, Math.ceil((new Date(first).getTime() - now.getTime()) / DAY)) : null,
    },
    spend: { last30DaysKes: last30, totalKes: total },
  };
}

module.exports = { buildSummary };

// =============================================================
// END OF FILE: backend/src/services/sellerSummaryService.js
// PROJECT: Rotavo Motors
// =============================================================