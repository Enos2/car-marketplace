// =============================================================
// FILE: backend/src/jobs/auctionSweepCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Runs every minute.
//     1. Closes live auctions whose end time has passed. The winner
//        is set only when the reserve price was met. Each auction is
//        closed with one atomic conditional update, so if the sweep
//        overlaps with itself (or a second server instance runs it)
//        an auction is still closed exactly once and notified once.
//     2. Cancels auctions that were never approved and whose end time
//        has already passed.
//     3. Once per auction, tells everyone who bid that it ends within the hour
//        (services/auctionEndingNotices.js).
//     4. Once per auction, tells the seller about the first bid and when the
//        hidden reserve price is met (services/auctionSellerNotices.js).
//   The winner and the seller receive in-app notifications.
// =============================================================

'use strict';

const cron = require('node-cron');
const Auction = require('../models/Auction');
const Bid = require('../models/Bid');
const logger = require('../utils/logger');
const { notify } = require('../services/notificationService');
const { sendEndingSoonNotices } = require('../services/auctionEndingNotices');
const { sendSellerBidNotices } = require('../services/auctionSellerNotices');

let task = null;
let running = false;

async function closeDueAuctions(now) {
  const dueIds = await Auction.find({ status: 'live', endsAt: { $lte: now } })
    .select('_id')
    .lean();

  let closed = 0;
  for (const { _id } of dueIds) {
    // The filter makes this a no-op if another run already closed it.
    const a = await Auction.findOneAndUpdate(
      { _id, status: 'live', endsAt: { $lte: now } },
      [
        {
          $set: {
            status: 'ended',
            winner: {
              $cond: [
                {
                  $and: [
                    { $gt: ['$bidCount', 0] },
                    { $gte: ['$currentBidMinor', '$reserveMinor'] },
                    { $ne: ['$currentBidder', null] },
                  ],
                },
                '$currentBidder',
                null,
              ],
            },
          },
        },
      ],
      { new: true, updatePipeline: true }
    );
    if (!a) continue;
    closed += 1;

    const reserveMet = !!a.winner;
    logger.info('Auction ended', {
      auctionId: String(a._id),
      reserveMet,
      winner: a.winner ? String(a.winner) : null,
    });

    if (a.winner) {
      notify(a.winner, {
        type: 'auction.won',
        title: 'You won the auction',
        body: `Your bid won "${a.title}". The seller will be in touch to complete the sale.`,
        link: `/auctions/${a._id}`,
      });
    }
    notify(a.seller, {
      type: 'auction.ended',
      title: reserveMet ? 'Your auction has a winner' : 'Your auction ended without a winner',
      body: reserveMet
        ? `"${a.title}" ended and the reserve price was met.`
        : `"${a.title}" ended and the reserve price was not met.`,
      link: `/auctions/${a._id}`,
    });
  }
  return closed;
}

async function expireUnapproved(now) {
  const res = await Auction.updateMany(
    { status: 'pending', endsAt: { $lte: now } },
    { $set: { status: 'cancelled' } }
  );
  return res.modifiedCount || 0;
}

async function sweep() {
  const now = new Date();
  const closed = await closeDueAuctions(now);
  const expired = await expireUnapproved(now);
  // A failure here must never stop auctions from closing, so it is caught.
  await sendEndingSoonNotices({ Auction, Bid, notify, now }).catch((err) => {
    logger.error('Auction ending notices failed', { message: err.message });
  });
  await sendSellerBidNotices({ Auction, notify, now }).catch((err) => {
    logger.error('Auction seller notices failed', { message: err.message });
  });
  return closed + expired;
}

function start() {
  task = cron.schedule('* * * * *', async () => {
    if (running) return; // skip if the previous run is still going
    running = true;
    try {
      const changed = await sweep();
      if (changed > 0) logger.info('Auction sweep changed auctions', { count: changed });
    } catch (err) {
      logger.error('Auction sweep failed', { message: err.message });
    } finally {
      running = false;
    }
  });
  logger.info('Auction sweep scheduled (every minute)');
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop, sweep };

// =============================================================
// END OF FILE: backend/src/jobs/auctionSweepCron.js
// =============================================================