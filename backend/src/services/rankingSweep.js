// =============================================================
// FILE: backend/src/services/rankingSweep.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Keeps each published listing's stored rankScore up to date, so
//   "Best match" can sort with one indexed field (services/rankingRules.js
//   does the maths).
//
//   recomputeRanks() takes a batch of published listings, the ones never
//   scored first and then the ones scored longest ago, looks up which of
//   their sellers are verified in ONE query, scores each listing and
//   writes all results with one bulk update. It runs every 15 minutes
//   from the promotion job, which already holds a database lock, so
//   several servers do not repeat the work. Each write only touches
//   rankScore and rankUpdatedAt; no other field changes. The models are
//   passed in, so it is tested without a database.
// =============================================================

'use strict';

const { scoreListing } = require('./rankingRules');

const BATCH = 500;

/**
 * @param {{ Vehicle: object, User: object, now?: Date, limit?: number }} d
 * @returns {Promise<{ examined: number, updated: number }>}
 */
async function recomputeRanks({ Vehicle, User, now = new Date(), limit = BATCH }) {
  const rows = await Vehicle.find({ status: 'published' })
    .sort({ rankUpdatedAt: 1 })
    .limit(limit)
    .select('seller images description vin features location stats publishedAt createdAt featured flags')
    .lean();
  if (!rows.length) return { examined: 0, updated: 0 };

  const sellerIds = [...new Set(rows.map((r) => String(r.seller)))];
  const verified = new Set(
    (await User.find({ _id: { $in: sellerIds }, verificationStatus: 'verified' }).select('_id').lean())
      .map((u) => String(u._id))
  );

  const ops = rows.map((r) => ({
    updateOne: {
      filter: { _id: r._id },
      update: { $set: { rankScore: scoreListing(r, { sellerVerified: verified.has(String(r.seller)), now }).score, rankUpdatedAt: now } },
    },
  }));
  const res = await Vehicle.bulkWrite(ops, { ordered: false });
  return { examined: rows.length, updated: (res && (res.modifiedCount ?? res.nModified)) ?? ops.length };
}

module.exports = { recomputeRanks, BATCH };

// =============================================================
// END OF FILE: backend/src/services/rankingSweep.js
// PROJECT: Rotavo Motors
// =============================================================
