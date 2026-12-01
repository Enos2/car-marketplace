// =============================================================
// FILE: backend/src/services/listingRiskService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Scam and quality signals for a vehicle listing, shown to
//   moderators next to the listing. It NEVER rejects or hides a
//   listing by itself: a human decides. The score only helps the
//   moderation queue spot the listings that need a closer look.
//
//   Signals (each adds points, total capped at 100):
//     duplicate_photos         a photo already used by another seller
//     duplicate_vin            the same VIN or chassis number is on another
//                              seller's listing
//     price_far_below_market   price under 50% of similar listings
//     price_below_market       price under 70% of similar listings
//     price_far_above_market   price over 200% of similar listings
//     zero_price               price is 0
//     few_photos               fewer than 3 photos
//     low_mileage_for_age      almost no mileage on an old car
//     extreme_mileage          mileage over 1,000,000 km
//     contact_in_description   phone number or email typed into the
//                              description (moves buyers off-platform)
//     scam_phrases             wording used in advance-payment scams
//     new_seller               seller account under 3 days old
//
//   Levels: low (0-24), medium (25-49), high (50+).
//
//   assessListing is a pure function (unit-tested). assessAndStore
//   gathers similar listings and the seller, then writes the result
//   onto vehicle.flags (the caller saves the vehicle).
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const logger = require('../utils/logger');

const MILES_TO_KM = 1.609344;
const MIN_COMPARABLES = 3;
const NEW_SELLER_DAYS = 3;

const SCAM_PATTERNS = [
  /western\s*union/i,
  /money\s*gram/i,
  /gift\s*card/i,
  /pay\s+(a\s+)?(deposit|fee)\s+(first|before)/i,
  /send\s+(me\s+)?(the\s+)?(money|deposit)/i,
  /(i\s+am|i'm)\s+(currently\s+)?(abroad|overseas|out of the country)/i,
  /shipping\s+agent/i,
];

// Kenyan mobile numbers (07xx / 01xx / +254 7xx / 254 1xx) or any
// international number written with a leading "+". Deliberately NOT
// "any long run of digits", which would match years and prices.
const PHONE_PATTERN = /(?:\+|\b)(?:254|0)[\s-]?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b|\+\d{1,3}[\s-]?\d{2,4}[\s-]?\d{3,4}[\s-]?\d{3,4}/;
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function median(numbers) {
  const sorted = numbers.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function levelFor(score) {
  if (score >= 50) return 'high';
  if (score >= 25) return 'medium';
  return 'low';
}

/**
 * Score a listing.
 * @param {object} vehicle plain vehicle object
 * @param {{ comparablePrices?: number[], seller?: { createdAt?: Date }, duplicateVin?: boolean, now?: Date }} [context]
 *        comparablePrices must be in the SAME currency as the vehicle.
 * @returns {{ score: number, level: 'low'|'medium'|'high', reasons: Array<{code:string,message:string,points:number}> }}
 */
function assessListing(vehicle, context = {}) {
  const v = vehicle && typeof vehicle.toObject === 'function' ? vehicle.toObject() : vehicle || {};
  const now = context.now || new Date();
  const reasons = [];
  const add = (code, message, points) => reasons.push({ code, message, points });

  // ---- photos ------------------------------------------------
  if (v.flags && v.flags.duplicateImage) {
    add('duplicate_photos', 'A photo on this listing is already used by another seller.', 40);
  }
  if (context.duplicateVin) {
    add('duplicate_vin', 'The same VIN or chassis number is on another seller\'s listing.', 40);
  }
  const photoCount = Array.isArray(v.images) ? v.images.length : 0;
  if (photoCount < 3) {
    add('few_photos', `Only ${photoCount} photo${photoCount === 1 ? '' : 's'}; most genuine listings have 3 or more.`, 10);
  }

  // ---- price -------------------------------------------------
  const price = Number(v.priceAmount);
  if (price === 0) {
    add('zero_price', 'Price is 0.', 15);
  } else if (Number.isFinite(price) && price > 0) {
    const comps = Array.isArray(context.comparablePrices) ? context.comparablePrices : [];
    if (comps.length >= MIN_COMPARABLES) {
      const mid = median(comps);
      if (mid > 0) {
        const ratio = price / mid;
        const pct = Math.round(ratio * 100);
        if (ratio < 0.5) {
          add('price_far_below_market', `Price is ${pct}% of the typical price for similar cars.`, 40);
        } else if (ratio < 0.7) {
          add('price_below_market', `Price is ${pct}% of the typical price for similar cars.`, 20);
        } else if (ratio > 2) {
          add('price_far_above_market', `Price is ${pct}% of the typical price for similar cars (possible typo).`, 10);
        }
      }
    }
  }

  // ---- mileage -----------------------------------------------
  const rawMileage = Number(v.mileage);
  if (Number.isFinite(rawMileage) && rawMileage >= 0) {
    const km = v.mileageUnit === 'mi' ? rawMileage * MILES_TO_KM : rawMileage;
    const age = now.getFullYear() - Number(v.year);
    if (km > 1_000_000) {
      add('extreme_mileage', 'Mileage is over 1,000,000 km.', 15);
    } else if (v.condition !== 'new' && Number.isFinite(age) && age >= 3 && km < 100) {
      add('low_mileage_for_age', `Only ${Math.round(km)} km on a ${age}-year-old car that is not listed as new.`, 15);
    }
  }

  // ---- description -------------------------------------------
  const description = typeof v.description === 'string' ? v.description : '';
  if (PHONE_PATTERN.test(description) || EMAIL_PATTERN.test(description)) {
    add('contact_in_description', 'Phone number or email typed into the description.', 15);
  }
  if (SCAM_PATTERNS.some((re) => re.test(description))) {
    add('scam_phrases', 'Description uses wording common in advance-payment scams.', 30);
  }

  // ---- seller ------------------------------------------------
  const sellerCreated = context.seller && context.seller.createdAt ? new Date(context.seller.createdAt) : null;
  if (sellerCreated && !Number.isNaN(sellerCreated.getTime())) {
    const ageDays = (now.getTime() - sellerCreated.getTime()) / 86_400_000;
    if (ageDays < NEW_SELLER_DAYS) {
      add('new_seller', `Seller account is ${Math.max(0, Math.floor(ageDays))} day(s) old.`, 10);
    }
  }

  const score = Math.min(100, reasons.reduce((sum, r) => sum + r.points, 0));
  return { score, level: levelFor(score), reasons };
}

/**
 * Gather context, score the listing and store the result on
 * vehicle.flags. The caller must save the vehicle afterwards.
 * Best-effort: on any failure the listing is simply left unscored.
 * @param {object} vehicle mongoose document
 * @param {{ VehicleModel?: object, UserModel?: object, now?: Date }} [deps] test seams
 * @returns {Promise<object|null>} the assessment, or null on failure
 */
async function assessAndStore(vehicle, deps = {}) {
  const VehicleModel = deps.VehicleModel || Vehicle;
  const UserModel = deps.UserModel || User;
  try {
    const exact = (value) => new RegExp(`^${escapeRegex(value)}$`, 'i');

    const [similar, seller, sameVin] = await Promise.all([
      VehicleModel.find({
        _id: { $ne: vehicle._id },
        status: 'published',
        make: exact(vehicle.make),
        model: exact(vehicle.model),
        year: { $gte: vehicle.year - 2, $lte: vehicle.year + 2 },
        priceCurrency: vehicle.priceCurrency,
        priceAmount: { $gt: 0 },
      })
        .select('priceAmount')
        .limit(100)
        .lean(),
      UserModel.findById(vehicle.seller).select('createdAt').lean(),
      vehicle.vin
        ? VehicleModel.findOne({
            _id: { $ne: vehicle._id },
            vin: vehicle.vin,
            seller: { $ne: vehicle.seller },
            status: { $in: ['pending', 'approved', 'published', 'reserved', 'sold'] },
          })
            .select('_id')
            .lean()
        : null,
    ]);

    const result = assessListing(vehicle, {
      comparablePrices: similar.map((s) => s.priceAmount),
      seller,
      duplicateVin: !!sameVin,
      now: deps.now,
    });

    vehicle.flags = vehicle.flags || {};
    vehicle.flags.riskScore = result.score;
    vehicle.flags.riskLevel = result.level;
    vehicle.flags.riskReasons = result.reasons;
    vehicle.flags.riskAssessedAt = new Date();
    return result;
  } catch (err) {
    logger.warn('Listing risk assessment failed (non-fatal)', { reason: err.message });
    return null;
  }
}

/** True when the text uses wording common in advance-payment scams. */
function hasScamWording(text) {
  return SCAM_PATTERNS.some((re) => re.test(String(text || '')));
}

module.exports = {
  hasScamWording,
  median,
  levelFor,
  assessListing,
  assessAndStore,
};

// =============================================================
// END OF FILE: backend/src/services/listingRiskService.js
// =============================================================
