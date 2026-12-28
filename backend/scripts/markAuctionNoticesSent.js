// =============================================================
// FILE: backend/scripts/markAuctionNoticesSent.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One-off helper for Rotavo Motors. Run it ONCE, before the first deploy
//   that sends sellers the "first bid" and "reserve met" notices. It marks the
//   live auctions that already have bids as already notified, so sellers do not
//   receive a burst of old news when the sweep first runs.
//
//   Usage (from the backend folder):
//     node scripts/markAuctionNoticesSent.js            # report only, changes nothing
//     node scripts/markAuctionNoticesSent.js --apply    # mark them as sent
//
//   Safe to run more than once. It prints counts only: no names, no amounts.
//   The connection string is read from MONGODB_URI in the project-root .env.
// =============================================================

'use strict';

const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { connectDB, disconnectDB } = require('../src/config/db');
const Auction = require('../src/models/Auction');
const { plan, apply } = require('../src/services/auctionNoticeBackfill');

(async () => {
  try {
    await connectDB();
    const doApply = process.argv.includes('--apply');
    if (!doApply) {
      const p = await plan({ Auction });
      console.log(`Live auctions with a bid and no "first bid" mark: ${p.firstBid}`);
      console.log(`Live auctions at or above the reserve and no "reserve met" mark: ${p.reserveMet}`);
      console.log('Nothing was changed. Add --apply to mark them as already notified.');
    } else {
      const done = await apply({ Auction });
      console.log(`Marked ${done.firstBid} auctions as "first bid" notified.`);
      console.log(`Marked ${done.reserveMet} auctions as "reserve met" notified.`);
    }
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('Failed:', err.message);
    try { await disconnectDB(); } catch { /* ignore */ }
    process.exit(1);
  }
})();

// =============================================================
// END OF FILE: backend/scripts/markAuctionNoticesSent.js
// =============================================================