// =============================================================
// FILE: backend/src/controllers/financeController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/finance/estimate   public vehicle-finance calculator.
//
//   Query: price (or vehicleId of a PUBLISHED listing, whose price is used),
//          deposit, months (6 to 96, default 48), rate (% a year, default 14),
//          income (monthly, optional, for an affordability note).
//   Answer: { data: estimate, compare: [24, 36, 48, 60 month options],
//             defaults, currency, vehicle? }.
//
//   Nothing is stored and nothing identifies the caller. It is an estimate,
//   not a loan offer; the answer says so.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const rules = require('../services/financingRules');

const estimate = asyncHandler(async (req, res) => {
  const q = req.query || {};
  let price = q.price;
  let currency = 'KES';
  let vehicle;

  if (q.vehicleId !== undefined && q.vehicleId !== '') {
    if (!mongoose.isValidObjectId(String(q.vehicleId))) throw ApiError.badRequest('Invalid vehicle');
    const v = await Vehicle.findOne({ _id: String(q.vehicleId), status: 'published', deletedAt: null })
      .select('priceAmount priceCurrency year make model').lean();
    if (!v) throw ApiError.notFound('Vehicle not found');
    price = v.priceAmount / 100; // stored in minor units
    currency = v.priceCurrency || 'KES';
    vehicle = { _id: v._id, label: [v.year, v.make, v.model].filter(Boolean).join(' ') };
  }

  const input = { price, deposit: q.deposit, months: q.months, ratePct: q.rate, income: q.income };
  const data = rules.estimate(input);
  const compare = rules.compareTerms(input);

  res.json({
    data,
    compare,
    currency,
    ...(vehicle ? { vehicle } : {}),
    defaults: { ratePct: rules.DEFAULT_RATE_PCT, months: rules.DEFAULT_MONTHS },
    disclaimer: 'This is an estimate only. A lender will add fees and insurance and set its own rate.',
  });
});

module.exports = { estimate };

// =============================================================
// END OF FILE: backend/src/controllers/financeController.js
// PROJECT: Rotavo Motors
// =============================================================