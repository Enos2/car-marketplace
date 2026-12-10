// =============================================================
// FILE: backend/src/services/bulkPriceService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rules for changing many listing prices at once (pure, no database).
//     - parsePercent(v)       a number from -50 to 50, not 0
//     - cleanIds(ids)         up to MAX_IDS distinct valid ids
//     - newPrice(amount, pct) the new price in minor units (cents), rounded
//                             to a whole shilling or dollar, never below
//                             MIN_AMOUNT
//   Limits keep a slip of the finger (for example 500 instead of 5) from
//   wrecking a whole stock list: at most 50 percent either way.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MAX_IDS = 50;
const MAX_PERCENT = 50;
const MIN_AMOUNT = 10000; // 100.00 in minor units

function parsePercent(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n === 0 || Math.abs(n) > MAX_PERCENT) {
    throw ApiError.badRequest(`percent must be a number from -${MAX_PERCENT} to ${MAX_PERCENT}, and not 0`);
  }
  return Math.round(n * 100) / 100;
}

function cleanIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw ApiError.badRequest('Choose at least one listing');
  const seen = new Set();
  for (const id of ids) {
    if (typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)) seen.add(id.toLowerCase());
  }
  if (seen.size === 0) throw ApiError.badRequest('No valid listing ids');
  if (seen.size > MAX_IDS) throw ApiError.badRequest(`At most ${MAX_IDS} listings at a time`);
  return [...seen];
}

function newPrice(amount, percent) {
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return null;
  const raw = a * (1 + percent / 100);
  const whole = Math.round(raw / 100) * 100;
  return Math.max(MIN_AMOUNT, whole);
}

module.exports = { MAX_IDS, MAX_PERCENT, MIN_AMOUNT, parsePercent, cleanIds, newPrice };

// =============================================================
// END OF FILE: backend/src/services/bulkPriceService.js
// PROJECT: Rotavo Motors
// =============================================================