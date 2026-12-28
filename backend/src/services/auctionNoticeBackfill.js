// =============================================================
// FILE: backend/src/services/auctionNoticeBackfill.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller notices "first bid" and "reserve met" (services/
//   auctionSellerNotices.js) look at every live auction that has not been
//   marked yet. On the day that feature is first deployed, live auctions that
//   ALREADY have bids would all count as new, and sellers would get a burst of
//   old news. This marks those auctions as already notified.
//
//   plan()   counts what would be marked and changes nothing.
//   apply()  marks them. Only auctions that are still live, still have bids and
//            are still unmarked are touched, so running it twice, or while the
//            site is running, is harmless.
//
//   The model is passed in, so it is tested without a database. Counts only:
//   nothing about sellers, bidders or amounts is read or returned.
// =============================================================

'use strict';

const FIRST_BID = { status: 'live', bidCount: { $gt: 0 }, firstBidNotifiedAt: null };
const RESERVE_MET = {
  status: 'live',
  bidCount: { $gt: 0 },
  reserveMetNotifiedAt: null,
  $expr: { $gte: ['$currentBidMinor', '$reserveMinor'] },
};

/** @returns {Promise<{ firstBid: number, reserveMet: number }>} */
async function plan({ Auction }) {
  return {
    firstBid: await Auction.countDocuments(FIRST_BID),
    reserveMet: await Auction.countDocuments(RESERVE_MET),
  };
}

/** @returns {Promise<{ firstBid: number, reserveMet: number }>} how many auctions were marked */
async function apply({ Auction, now = new Date() }) {
  const a = await Auction.updateMany(FIRST_BID, { $set: { firstBidNotifiedAt: now } });
  const b = await Auction.updateMany(RESERVE_MET, { $set: { reserveMetNotifiedAt: now } });
  return { firstBid: (a && a.modifiedCount) || 0, reserveMet: (b && b.modifiedCount) || 0 };
}

module.exports = { FIRST_BID, RESERVE_MET, plan, apply };

// =============================================================
// END OF FILE: backend/src/services/auctionNoticeBackfill.js
// PROJECT: Rotavo Motors
// =============================================================