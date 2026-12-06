// =============================================================
// FILE: backend/src/services/priceInsightService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Price history and "is this a fair price?" for a listing. Pure.
//     - nextHistory(history, prev, next, now)   adds a price change
//     - buildInsight(vehicle, comparables)      price vs similar cars
//     - buildGuide(comparables, currency)       price range for a car that is
//                                               not listed yet (seller guide)
//
//   The insight compares a listing with other PUBLISHED listings of the
//   same make and model, within 2 model years, in the SAME currency
//   (prices are never converted). With fewer than 3 comparables it says
//   "not enough data" instead of guessing. It is a guide, not a valuation.
// =============================================================

'use strict';

const { median } = require('./listingRiskService');

const MAX_HISTORY = 20;
const MIN_COMPARABLES = 3;
const FAIR_BAND_PERCENT = 5;

/**
 * @param {Array<{amount:number,currency:string,at:Date}>} history
 * @param {{priceAmount:number,priceCurrency:string,at?:Date}} prev price before the edit
 * @param {{priceAmount:number,priceCurrency:string}} next price after the edit
 * @returns {Array} the updated history (unchanged when the price did not change)
 */
function nextHistory(history, prev, next, now = new Date()) {
  const list = Array.isArray(history) ? history.map((h) => ({ ...h })) : [];
  if (prev.priceAmount === next.priceAmount && prev.priceCurrency === next.priceCurrency) return list;
  if (list.length === 0) {
    list.push({ amount: prev.priceAmount, currency: prev.priceCurrency, at: prev.at || now });
  }
  list.push({ amount: next.priceAmount, currency: next.priceCurrency, at: now });
  return list.slice(-MAX_HISTORY);
}

/** @returns {{ changes:number, firstAmount:number|null, currentAmount:number|null, changePercent:number|null }} */
function historySummary(history) {
  const list = Array.isArray(history) ? history : [];
  if (list.length < 2) return { changes: 0, firstAmount: list[0] ? list[0].amount : null, currentAmount: list[0] ? list[0].amount : null, changePercent: null };
  const first = list[0].amount;
  const last = list[list.length - 1].amount;
  return {
    changes: list.length - 1,
    firstAmount: first,
    currentAmount: last,
    changePercent: first > 0 ? Math.round(((last - first) / first) * 1000) / 10 : null,
  };
}

/**
 * @param {{priceAmount:number, priceCurrency:string}} vehicle
 * @param {Array<{priceAmount:number, priceCurrency:string}>} comparables
 */
function buildInsight(vehicle, comparables) {
  const prices = (Array.isArray(comparables) ? comparables : [])
    .filter((c) => c.priceCurrency === vehicle.priceCurrency && c.priceAmount > 0)
    .map((c) => c.priceAmount)
    .sort((a, b) => a - b);

  if (prices.length < MIN_COMPARABLES) {
    return { available: false, reason: 'not_enough_data', comparables: prices.length };
  }
  const med = median(prices);
  const diffPercent = Math.round(((vehicle.priceAmount - med) / med) * 1000) / 10;
  let verdict = 'fair';
  if (diffPercent < -FAIR_BAND_PERCENT) verdict = 'below_market';
  else if (diffPercent > FAIR_BAND_PERCENT) verdict = 'above_market';

  return {
    available: true,
    currency: vehicle.priceCurrency,
    comparables: prices.length,
    median: med,
    low: prices[0],
    high: prices[prices.length - 1],
    diffPercent,
    verdict,
  };
}

/**
 * Price guide for a seller who has not set a price yet. Same comparable rules
 * as buildInsight. Suggests a range of +/- FAIR_BAND_PERCENT around the median.
 * @param {Array<{priceAmount:number, priceCurrency:string}>} comparables
 * @param {string} currency
 */
function buildGuide(comparables, currency) {
  const prices = (Array.isArray(comparables) ? comparables : [])
    .filter((c) => c.priceCurrency === currency && c.priceAmount > 0)
    .map((c) => c.priceAmount)
    .sort((a, b) => a - b);

  if (prices.length < MIN_COMPARABLES) {
    return { available: false, reason: 'not_enough_data', comparables: prices.length };
  }
  const med = median(prices);
  const band = FAIR_BAND_PERCENT / 100;
  return {
    available: true,
    currency,
    comparables: prices.length,
    median: med,
    low: prices[0],
    high: prices[prices.length - 1],
    suggestedLow: Math.round(med * (1 - band)),
    suggestedHigh: Math.round(med * (1 + band)),
  };
}

module.exports = { MAX_HISTORY, MIN_COMPARABLES, FAIR_BAND_PERCENT, nextHistory, historySummary, buildInsight, buildGuide };

// =============================================================
// END OF FILE: backend/src/services/priceInsightService.js
// PROJECT: Rotavo Motors
// =============================================================
