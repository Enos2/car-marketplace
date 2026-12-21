// =============================================================
// FILE: backend/src/services/targetPrice.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rules for "tell me when this saved car reaches my price" (pure, no database).
//
//   cleanTarget(input, vehicle)  checks the price a buyer typed: a whole
//                                number above 0, below the car's price today
//                                (a target at or above the current price would
//                                fire at once), in the car's own currency.
//   isReached(fav, vehicle)      true when the saved car now costs the target
//                                or less (same currency) and the buyer has not
//                                been told yet.
//   savedChange(fav, vehicle)    "since you saved it": the price when it was
//                                saved and how much it moved (same currency
//                                only; otherwise null).
//   publicTarget(fav)            the only target fields a buyer's list shows.
//   Prices are in minor units (cents), like the vehicle's priceAmount.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MAX_TARGET = 10_000_000_000;

function cleanTarget(input, vehicle) {
  const n = typeof input === 'string' && /^\d{1,12}$/.test(input.trim()) ? Number(input.trim()) : input;
  if (!Number.isInteger(n) || n <= 0 || n > MAX_TARGET) {
    throw ApiError.badRequest('Enter your target price as a whole number above 0');
  }
  const current = Number(vehicle && vehicle.priceAmount);
  if (!Number.isFinite(current) || current <= 0) {
    throw ApiError.badRequest('This car has no price to compare with');
  }
  if (n >= current) {
    throw ApiError.badRequest('Pick a price below the price it has today');
  }
  return { amount: n, currency: vehicle.priceCurrency };
}

function isReached(fav, vehicle) {
  if (!fav || !vehicle) return false;
  if (!(Number(fav.targetAmount) > 0) || fav.targetNotifiedAt) return false;
  if (fav.targetCurrency !== vehicle.priceCurrency) return false;
  const price = Number(vehicle.priceAmount);
  return Number.isFinite(price) && price >= 0 && price <= Number(fav.targetAmount);
}

function savedChange(fav, vehicle) {
  if (!fav || !vehicle || !(Number(fav.savedAmount) > 0)) return null;
  if (fav.savedCurrency !== vehicle.priceCurrency) return null;
  const now = Number(vehicle.priceAmount);
  if (!Number.isFinite(now)) return null;
  const diff = now - Number(fav.savedAmount);
  return {
    amount: Number(fav.savedAmount),
    currency: fav.savedCurrency,
    diff,
    percent: Math.round((diff / Number(fav.savedAmount)) * 1000) / 10,
  };
}

function publicTarget(fav) {
  if (!fav || !(Number(fav.targetAmount) > 0)) return null;
  return { amount: fav.targetAmount, currency: fav.targetCurrency, reachedAt: fav.targetNotifiedAt || null };
}

module.exports = { cleanTarget, isReached, savedChange, publicTarget, MAX_TARGET };

// =============================================================
// END OF FILE: backend/src/services/targetPrice.js
// PROJECT: Rotavo Motors
// =============================================================