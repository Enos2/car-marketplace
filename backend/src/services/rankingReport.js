// =============================================================
// FILE: backend/src/services/rankingReport.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure helpers for the administrator's "Best match" inspector (no
//   database here, tested).
//
//   fillBuckets(rows)  turns grouped counts ([{ _id: 40, count: 7 }, ...],
//                      where _id is the lower edge of a 10-point band) into
//                      all ten bands 0-9 ... 90-100, zeros included, so the
//                      chart never has gaps.
//   explain(vehicle, { sellerVerified, now })  the full score breakdown
//                      for one listing, WITH the fraud-risk effects that
//                      sellers never see: quality, freshness, interest,
//                      trust (verified and risk), featured bonus and risk
//                      penalty, next to the stored score and when it was
//                      last refreshed, and whether the stored score has
//                      drifted from a fresh calculation by more than 1 point.
// =============================================================

'use strict';

const { scoreListing } = require('./rankingRules');

const BAND = 10;
const BANDS = 10;

function fillBuckets(rows) {
  const counts = new Map();
  for (const r of rows || []) {
    const lower = Math.min((BANDS - 1) * BAND, Math.max(0, Math.floor(Number(r && r._id) / BAND) * BAND));
    if (Number.isFinite(lower)) counts.set(lower, (counts.get(lower) || 0) + (Number(r.count) || 0));
  }
  return Array.from({ length: BANDS }, (_, i) => {
    const from = i * BAND;
    return { from, to: i === BANDS - 1 ? 100 : from + BAND - 1, count: counts.get(from) || 0 };
  });
}

function explain(vehicle, { sellerVerified = false, now = new Date() } = {}) {
  const fresh = scoreListing(vehicle, { sellerVerified, now });
  const stored = Number(vehicle.rankScore) || 0;
  return {
    stored,
    storedAt: vehicle.rankUpdatedAt || null,
    fresh: fresh.score,
    stale: Math.abs(fresh.score - stored) > 1,
    sellerVerified: !!sellerVerified,
    parts: fresh.parts,
    risk: {
      score: Number(vehicle.flags && vehicle.flags.riskScore) || 0,
      level: (vehicle.flags && vehicle.flags.riskLevel) || 'low',
    },
  };
}

module.exports = { fillBuckets, explain, BAND, BANDS };

// =============================================================
// END OF FILE: backend/src/services/rankingReport.js
// PROJECT: Rotavo Motors
// =============================================================
