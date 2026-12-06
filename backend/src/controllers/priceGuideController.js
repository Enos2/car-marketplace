// =============================================================
// FILE: backend/src/controllers/priceGuideController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/vehicles/price-guide?make=&model=&year=&currency=
//   Helps a seller choose a price BEFORE listing. Looks at live listings of
//   the same make and model (case-insensitive), within 2 model years, in the
//   same currency, and returns the cheapest, median and dearest price plus a
//   suggested range (median +/- 5 percent). Fewer than 3 similar listings
//   gives { available: false } rather than a guess.
//   Signed-in sellers and admins only. Read-only and aggregate: it returns
//   no seller names, ids or listing details, only prices.
//   A guide, not a valuation.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { buildGuide } = require('../services/priceInsightService');

const CURRENCIES = ['KES', 'USD'];

function str(value, max = 60) {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Clean and check the query. Throws a 400 for anything unusable. */
function parseGuideQuery(query) {
  const make = str(query.make);
  const model = str(query.model);
  const year = parseInt(str(query.year, 6), 10);
  const currency = (str(query.currency, 3) || 'KES').toUpperCase();
  if (!make || !model) throw ApiError.badRequest('Make and model are required');
  if (!Number.isFinite(year) || year < 1950 || year > new Date().getFullYear() + 1) {
    throw ApiError.badRequest('Enter a valid year');
  }
  if (!CURRENCIES.includes(currency)) throw ApiError.badRequest('Currency must be KES or USD');
  return { make, model, year, currency };
}

const getPriceGuide = asyncHandler(async (req, res) => {
  const { make, model, year, currency } = parseGuideQuery(req.query);
  const comparables = await Vehicle.find({
    status: 'published',
    make: new RegExp(`^${escapeRegex(make)}$`, 'i'),
    model: new RegExp(`^${escapeRegex(model)}$`, 'i'),
    priceCurrency: currency,
    year: { $gte: year - 2, $lte: year + 2 },
  })
    .select('priceAmount priceCurrency')
    .limit(200)
    .lean();
  res.set('Cache-Control', 'private, max-age=300');
  res.json({ data: buildGuide(comparables, currency) });
});

module.exports = { getPriceGuide, _internal: { parseGuideQuery } };

// =============================================================
// END OF FILE: backend/src/controllers/priceGuideController.js
// PROJECT: Rotavo Motors
// =============================================================
