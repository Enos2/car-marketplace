// =============================================================
// FILE: backend/src/services/duplicateListingService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rules for "duplicate this listing": a dealer with several similar cars
//   starts a new DRAFT from an existing one. Pure (no database).
//     buildCopy(source)   the fields a copy starts with
//     MAX_DRAFTS          how many drafts one seller may hold
//   What is copied: make, model, trim, year, price, mileage, condition, body,
//   fuel, transmission, location, description and features.
//   What is NOT copied, because it belongs to one particular car:
//   VIN or chassis number, photos, history and inspection details, status,
//   statistics, promotion, moderation and fraud flags.
// =============================================================

'use strict';

const MAX_DRAFTS = 50;

const COPIED = [
  'make', 'model', 'trim', 'year', 'priceAmount', 'priceCurrency', 'negotiable',
  'mileage', 'mileageUnit', 'condition', 'bodyType', 'fuelType', 'transmission',
  'description',
];

/** @param {object} source a listing (plain object or Mongoose document) */
function buildCopy(source) {
  const s = source && typeof source.toObject === 'function' ? source.toObject() : source || {};
  const out = {};
  for (const field of COPIED) {
    if (s[field] !== undefined) out[field] = s[field];
  }
  const loc = s.location || {};
  out.location = { country: loc.country, county: loc.county, city: loc.city };
  out.features = Array.isArray(s.features) ? s.features.filter((f) => typeof f === 'string').slice(0, 50) : [];
  return out;
}

module.exports = { MAX_DRAFTS, COPIED, buildCopy };

// =============================================================
// END OF FILE: backend/src/services/duplicateListingService.js
// PROJECT: Rotavo Motors
// =============================================================