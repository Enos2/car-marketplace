// =============================================================
// FILE: backend/src/services/sellerSummaryService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Reads the counts for one seller's dashboard summary and returns
//     { attention: [...], week: {...}, promotions: {...}, spend: {...} }
//   The models are passed in, so it is tested with fakes (no database).
//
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

const DAY = 86400000;

/**
 * @param {{ Vehicle: object, Inquiry: object, Offer: object, Payment: object, sellerId: any, now?: Date }} p
 */
async function buildSummary({ Vehicle, Inquiry, Offer, Payment, sellerId, now = new Date() }) {
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const monthAgo = new Date(now.getTime() - 30 * DAY);
  const in7 = new Date(now.getTime() + 7 * DAY);
  const in3 = new Date(now.getTime() + 3 * DAY);

  const [
    pendingOffers, dueFollowUps, newEnquiries, expiringListings, rejectedListings, draftListings,
    endingPromotions, refundsDue, enquiriesWeek, offersWeek, soldWeek, running, soonest, paidRows,
  ] = await Promise.all([
    Offer.countDocuments({ seller: sellerId, status: 'pending', expiresAt: { $gt: now } }),
    Inquiry.countDocuments({ seller: sellerId, status: { $ne: 'closed' }, followUpAt: { $lte: now } }),
    Inquiry.countDocuments({ seller: sellerId, status: 'new' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', expiresAt: { $gt: now, $lte: in7 } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'rejected' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'draft' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', promotedUntil: { $gt: now, $lte: in3 } }),
    Payment.countDocuments({ user: sellerId, status: 'paid', activation: 'not_applied', refundedAt: null }),
    Inquiry.countDocuments({ seller: sellerId, createdAt: { $gte: weekAgo } }),
    Offer.countDocuments({ seller: sellerId, createdAt: { $gte: weekAgo } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'sold', soldAt: { $gte: weekAgo } }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published', promotedUntil: { $gt: now } }),
    Vehicle.find({ seller: sellerId, status: 'published', promotedUntil: { $gt: now } })
      .sort({ promotedUntil: 1 }).limit(1).select('promotedUntil').lean(),
    Payment.find({ user: sellerId, status: 'paid', refundedAt: null }).select('amountMinor paidAt').limit(1000).lean(),
  ]);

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
      refundsDue, pendingOffers, dueFollowUps, newEnquiries, expiringListings, rejectedListings, draftListings, endingPromotions,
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
