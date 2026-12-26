// =============================================================
// FILE: backend/src/services/auctionSellerNotices.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells the SELLER of a live auction two things, once each:
//     1. the auction received its first bid;
//     2. the highest bid reached the hidden reserve price.
//   If the very first bid already meets the reserve, only the "reserve met"
//   notice is sent (one message, not two).
//
//   Each auction is claimed with an atomic update first, so two servers cannot
//   both send. The text carries the auction title (already public) and a link.
//   No amounts, no bidder names: the reserve price and the bids stay out of
//   notifications, and the reserve is never shown to buyers.
//   Called from the auction sweep (jobs/auctionSweepCron.js, every minute).
// =============================================================

'use strict';

const logger = require('../utils/logger');

const BATCH = 100;

function titleOf(a) {
  return String(a.title || 'Your auction').slice(0, 120);
}

function firstBidMessage(a) {
  return {
    type: 'auction.bid',
    title: 'Your auction received its first bid',
    body: `"${titleOf(a)}" has its first bid. Open it to follow the bidding.`,
    link: `/auctions/${a._id}`,
  };
}

function reserveMetMessage(a) {
  return {
    type: 'auction.bid',
    title: 'The reserve price on your auction has been met',
    body: `The highest bid on "${titleOf(a)}" has reached your reserve price.`,
    link: `/auctions/${a._id}`,
  };
}

async function claimAndSend({ Auction, notify, now, rows, field, alsoMark, build, out }) {
  for (const a of rows || []) {
    try {
      const claim = await Auction.updateOne(
        { _id: a._id, status: 'live', [field]: null },
        { $set: { [field]: now } }
      );
      if (!claim || !claim.modifiedCount) { out.skipped += 1; continue; }
      if (alsoMark) {
        // So the first-bid notice is not sent as well. Only touches auctions not marked yet.
        await Auction.updateOne({ _id: a._id, [alsoMark]: null }, { $set: { [alsoMark]: now } });
      }
      await notify(a.seller, build(a));
      out.sent += 1;
    } catch (err) {
      out.failed += 1;
      logger.warn('Auction seller notice failed for one auction', { reason: err && err.message });
    }
  }
}

/**
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendSellerBidNotices({ Auction, notify, now = new Date() }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };

  // 1. Reserve met (also marks the first-bid notice as done, so only one message goes out).
  const reserveRows = await Auction.find({
    status: 'live',
    bidCount: { $gt: 0 },
    reserveMetNotifiedAt: null,
    $expr: { $gte: ['$currentBidMinor', '$reserveMinor'] },
  }).select('_id title seller').limit(BATCH).lean();
  out.examined += (reserveRows || []).length;
  await claimAndSend({
    Auction, notify, now, rows: reserveRows, out, build: reserveMetMessage,
    field: 'reserveMetNotifiedAt', alsoMark: 'firstBidNotifiedAt',
  });

  // 2. First bid.
  const firstRows = await Auction.find({
    status: 'live',
    bidCount: { $gt: 0 },
    firstBidNotifiedAt: null,
  }).select('_id title seller').limit(BATCH).lean();
  out.examined += (firstRows || []).length;
  await claimAndSend({
    Auction, notify, now, rows: firstRows, out, build: firstBidMessage,
    field: 'firstBidNotifiedAt',
  });

  return out;
}

module.exports = { firstBidMessage, reserveMetMessage, sendSellerBidNotices };

// =============================================================
// END OF FILE: backend/src/services/auctionSellerNotices.js
// PROJECT: Rotavo Motors
// =============================================================