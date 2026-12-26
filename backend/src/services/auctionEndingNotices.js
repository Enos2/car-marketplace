// =============================================================
// FILE: backend/src/services/auctionEndingNotices.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One reminder to everyone who bid on a live auction when it is about to end
//   (within the next hour), so nobody misses the last minutes. The notice has
//   its own type (auction.ending), so bidders can switch it off in the
//   notification settings.
//
//   Each auction is claimed with an atomic update first (endingSoonNotifiedAt),
//   so two servers cannot both send, and a late bid that extends the end time
//   (anti-sniping) never triggers a second reminder.
//   The bidder gets a plain "ends within the hour" text with the auction title
//   (already public) and a link. No amounts, no names of other bidders, and the
//   hidden reserve price is never mentioned.
//   Called from the auction sweep (jobs/auctionSweepCron.js, every minute).
// =============================================================

'use strict';

const logger = require('../utils/logger');

const WINDOW_MINUTES = 60;
const BATCH = 100;
const MAX_BIDDERS = 500;

function endingMessage(auction) {
  return {
    type: 'auction.ending',
    title: 'An auction you bid on ends within the hour',
    body: `"${String(auction.title || 'An auction').slice(0, 120)}" closes soon. Open it to check the current bid.`,
    link: `/auctions/${auction._id}`,
  };
}

/**
 * @returns {Promise<{ examined: number, sent: number, skipped: number, failed: number }>}
 */
async function sendEndingSoonNotices({ Auction, Bid, notify, now = new Date() }) {
  const out = { examined: 0, sent: 0, skipped: 0, failed: 0 };
  const rows = await Auction.find({
    status: 'live',
    endingSoonNotifiedAt: null,
    endsAt: { $gt: now, $lte: new Date(now.getTime() + WINDOW_MINUTES * 60000) },
  }).select('_id title').limit(BATCH).lean();
  out.examined = (rows || []).length;

  for (const a of rows || []) {
    try {
      const claim = await Auction.updateOne(
        { _id: a._id, status: 'live', endingSoonNotifiedAt: null },
        { $set: { endingSoonNotifiedAt: now } }
      );
      if (!claim || !claim.modifiedCount) { out.skipped += 1; continue; }
      const bidders = (await Bid.distinct('bidder', { auction: a._id })) || [];
      const msg = endingMessage(a);
      for (const b of bidders.slice(0, MAX_BIDDERS)) {
        try {
          await notify(b, msg);
          out.sent += 1;
        } catch (err) {
          out.failed += 1;
          logger.warn('Auction ending notice failed for one bidder', { reason: err && err.message });
        }
      }
    } catch (err) {
      out.failed += 1;
      logger.warn('Auction ending notices failed for one auction', { reason: err && err.message });
    }
  }
  return out;
}

module.exports = { WINDOW_MINUTES, endingMessage, sendEndingSoonNotices };

// =============================================================
// END OF FILE: backend/src/services/auctionEndingNotices.js
// PROJECT: Rotavo Motors
// =============================================================