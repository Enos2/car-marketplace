// =============================================================
// FILE: backend/src/services/rankingInsight.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells a seller where their listing stands in "Best match" and what
//   would lift it (rules in services/rankingRules.js; no database here).
//
//   buildRanking({ vehicle, sellerVerified, now, ahead, total }) returns:
//     score      the stored Best match score (0 to 100)
//     position   1 + the number of live listings scoring higher, with
//                outOf (live listings), or null when not live
//     breakdown  quality, freshness and interest, each with its maximum
//     tips       up to 4 concrete fixes, biggest gain first, each with the
//                approximate points it would add: more photos, a longer
//                description, a VIN, more features, a city, getting the
//                account verified
//
//   The fraud-risk score and flags are NEVER returned here: telling a
//   seller exactly how risk moves the score would teach scammers how to
//   stay under the limits. The trust part is shown only as "verified or not".
// =============================================================

'use strict';

const { scoreListing } = require('./rankingRules');

const MAX_TIPS = 4;

function tipsFor(v, sellerVerified) {
  const photos = Array.isArray(v.images) ? v.images.length : 0;
  const descLen = String(v.description || '').trim().length;
  const features = Array.isArray(v.features) ? v.features.length : 0;
  const hasVin = String(v.vin || '').trim().length >= 5;
  const hasCity = !!(v.location && String(v.location.city || '').trim());

  const out = [];
  if (!sellerVerified) {
    out.push({ code: 'verify', gain: 12, text: 'Get your account verified. Verified sellers rank higher and buyers trust them more.' });
  }
  if (photos < 8) {
    const n = 8 - photos;
    out.push({ code: 'photos', gain: (n / 8) * 12, text: `Add ${n} more photo${n === 1 ? '' : 's'} (8 is the most that counts).` });
  }
  if (descLen < 300) {
    out.push({ code: 'description', gain: ((300 - descLen) / 300) * 8, text: 'Write a fuller description: service history, condition, reason for selling (300 characters or more).' });
  }
  if (!hasVin) {
    out.push({ code: 'vin', gain: 4, text: 'Add the VIN or chassis number. It is shown masked to buyers.' });
  }
  if (features < 5) {
    const n = 5 - features;
    out.push({ code: 'features', gain: (n / 5) * 3, text: `List ${n} more feature${n === 1 ? '' : 's'} (5 or more counts fully).` });
  }
  if (!hasCity) {
    out.push({ code: 'city', gain: 3, text: 'Add the city where the car can be viewed.' });
  }
  return out
    .filter((t) => t.gain >= 0.5)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, MAX_TIPS)
    .map((t) => ({ code: t.code, points: Math.round(t.gain), text: t.text }));
}

function buildRanking({ vehicle, sellerVerified = false, now = new Date(), ahead = null, total = null }) {
  const { parts } = scoreListing(vehicle, { sellerVerified, now });
  const live = vehicle.status === 'published';
  return {
    score: Math.round((Number(vehicle.rankScore) || 0) * 100) / 100,
    position: live && Number.isFinite(ahead) ? ahead + 1 : null,
    outOf: live && Number.isFinite(total) ? total : null,
    verified: !!sellerVerified,
    breakdown: [
      { code: 'quality', label: 'Listing quality', value: parts.quality, max: 30 },
      { code: 'freshness', label: 'Freshness', value: parts.freshness, max: 25 },
      { code: 'interest', label: 'Buyer interest', value: parts.engagement, max: 25 },
    ],
    tips: tipsFor(vehicle, sellerVerified),
  };
}

module.exports = { buildRanking, MAX_TIPS };

// =============================================================
// END OF FILE: backend/src/services/rankingInsight.js
// PROJECT: Rotavo Motors
// =============================================================
