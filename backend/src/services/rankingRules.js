// =============================================================
// FILE: backend/src/services/rankingRules.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "Best match" ranking for listings (no database here, tested).
//
//   scoreListing(vehicle, { sellerVerified, now }) returns a score from 0
//   to 100 made of four honest parts. Nothing is hidden or secret: the
//   same breakdown is returned so a seller can be told how to improve.
//
//     quality     (0 to 30)  complete listings rank higher:
//                            photos (up to 8) 12, a real description 8,
//                            a VIN or chassis number 4, features listed 3,
//                            a city 3
//     freshness   (0 to 25)  halves every 14 days since it went live
//     engagement  (0 to 25)  buyer interest per day online (views 1,
//                            saves 8, enquiries 20), with diminishing
//                            returns so one viral listing cannot swamp
//                            the rest; new listings are treated as at
//                            least 3 days old so a lucky first hour does
//                            not decide the rank
//     trust       (0 to 20)  verified seller 12, plus up to 8 for a low
//                            fraud-risk score (0 risk = 8, 100 = 0)
//
//   Then: featured by an administrator +10, and a high fraud-risk level
//   -20. The result is clamped to 0..100 and rounded to 2 decimals.
//   Price is NOT part of the score: a cheaper car is not "better", and
//   buyers sort by price when they want to.
// =============================================================

'use strict';

const DAY = 86400000;
const HALF_LIFE_DAYS = 14;
const MIN_AGE_DAYS = 3;

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * @param {object} v  listing (images, description, vin, features, location, stats, publishedAt, createdAt, featured, flags)
 * @param {{ sellerVerified?: boolean, now?: Date }} [opts]
 * @returns {{ score: number, parts: { quality: number, freshness: number, engagement: number, trust: number, featured: number, riskPenalty: number } }}
 */
function scoreListing(v, { sellerVerified = false, now = new Date() } = {}) {
  const photos = Array.isArray(v.images) ? v.images.length : 0;
  const descLen = String(v.description || '').trim().length;
  const features = Array.isArray(v.features) ? v.features.length : 0;
  const hasVin = String(v.vin || '').trim().length >= 5;
  const hasCity = !!(v.location && String(v.location.city || '').trim());

  const quality =
    (Math.min(photos, 8) / 8) * 12 +
    (Math.min(descLen, 300) / 300) * 8 +
    (hasVin ? 4 : 0) +
    (features >= 5 ? 3 : (features / 5) * 3) +
    (hasCity ? 3 : 0);

  const startedAt = new Date(v.publishedAt || v.createdAt || now).getTime();
  const ageDays = Math.max(0, (now.getTime() - startedAt) / DAY);
  const freshness = 25 * 0.5 ** (ageDays / HALF_LIFE_DAYS);

  const stats = v.stats || {};
  const interest = (Number(stats.views) || 0) + 8 * (Number(stats.favorites) || 0) + 20 * (Number(stats.enquiries) || 0);
  const perDay = interest / Math.max(MIN_AGE_DAYS, ageDays);
  const engagement = 25 * (1 - Math.exp(-perDay / 10));

  const risk = clamp(Number(v.flags && v.flags.riskScore) || 0, 0, 100);
  const trust = (sellerVerified ? 12 : 0) + 8 * (1 - risk / 100);

  const featured = v.featured ? 10 : 0;
  const riskPenalty = v.flags && v.flags.riskLevel === 'high' ? 20 : 0;

  const score = clamp(quality + freshness + engagement + trust + featured - riskPenalty, 0, 100);
  return {
    score: round2(score),
    parts: {
      quality: round2(quality),
      freshness: round2(freshness),
      engagement: round2(engagement),
      trust: round2(trust),
      featured,
      riskPenalty,
    },
  };
}

module.exports = { scoreListing, HALF_LIFE_DAYS, MIN_AGE_DAYS };

// =============================================================
// END OF FILE: backend/src/services/rankingRules.js
// PROJECT: Rotavo Motors
// =============================================================
