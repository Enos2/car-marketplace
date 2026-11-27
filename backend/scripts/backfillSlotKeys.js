// =============================================================
// FILE: backend/scripts/backfillSlotKeys.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One-off migration for Rotavo Motors. Viewings created before the
//   double-booking protection existed have no slot keys, so the
//   database cannot see them when checking for clashes. This script
//   adds slot keys to every ACTIVE viewing that lacks them.
//
//   If two existing active viewings overlap (a past double booking),
//   the second one cannot receive keys. It is reported and left
//   alone for an administrator to reschedule or cancel.
//
//   Safe to run more than once. Run it after deploying the new
//   backend and before opening bookings to buyers.
//
// Usage:
//   cd backend
//   node scripts/backfillSlotKeys.js
// =============================================================

'use strict';

const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { connectDB, disconnectDB } = require('../src/config/db');
const Viewing = require('../src/models/Viewing');
const { INACTIVE_BOOKING_STATUSES, slotKeysFor } = require('../src/utils/slots');

(async () => {
  try {
    await connectDB();
    await Viewing.init(); // make sure the unique index exists

    const cursor = Viewing.find({
      bookingStatus: { $nin: INACTIVE_BOOKING_STATUSES },
      $or: [{ slotKeys: { $exists: false } }, { slotKeys: null }, { slotKeys: { $size: 0 } }],
    })
      .sort({ createdAt: 1 })
      .cursor();

    let updated = 0;
    const conflicts = [];

    for await (const viewing of cursor) {
      const keys = slotKeysFor({
        seller: viewing.seller,
        date: viewing.date,
        startTime: viewing.startTime,
        endTime: viewing.endTime,
      });
      if (keys.length === 0) continue;
      try {
        await Viewing.collection.updateOne({ _id: viewing._id }, { $set: { slotKeys: keys } });
        updated += 1;
      } catch (err) {
        if (err && err.code === 11000) conflicts.push(viewing.reference);
        else throw err;
      }
    }

    console.log(`Added slot keys to ${updated} viewings`);
    if (conflicts.length > 0) {
      console.log('These viewings overlap an earlier booking and need manual attention:');
      conflicts.forEach((ref) => console.log(`  - ${ref}`));
    }
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('Failed:', err.message);
    await disconnectDB();
    process.exit(1);
  }
})();

// =============================================================
// END OF FILE: backend/scripts/backfillSlotKeys.js
// =============================================================
