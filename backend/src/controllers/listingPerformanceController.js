// =============================================================
// FILE: backend/src/controllers/listingPerformanceController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/vehicles/mine/:id/performance
//   How one of the seller's own listings is doing: views, saves,
//   enquiries, offers, rates and plain tips (rules in
//   services/listingPerformance.js). Only the owner (or an admin) can open
//   it. Counts only: no buyer names or contact details are returned.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const Favorite = require('../models/Favorite');
const Inquiry = require('../models/Inquiry');
const Offer = require('../models/Offer');
const perf = require('../services/listingPerformance');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

const getPerformance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const vehicle = await Vehicle.findById(id)
    .select('seller status year make model stats publishedAt createdAt expiresAt promotedUntil images description vin')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (String(vehicle.seller) !== String(req.userId) && req.user.role !== 'admin') {
    throw ApiError.forbidden('Not your listing');
  }

  const [favorites, enquiries, offers] = await Promise.all([
    Favorite.countDocuments({ vehicle: vehicle._id }),
    Inquiry.countDocuments({ vehicle: vehicle._id }),
    Offer.countDocuments({ vehicle: vehicle._id }),
  ]);
  const out = perf.build({ vehicle, favorites, enquiries, offers });
  res.json({
    data: {
      vehicle: { _id: vehicle._id, label: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' '), status: vehicle.status },
      ...out,
    },
  });
});

module.exports = { getPerformance };

// =============================================================
// END OF FILE: backend/src/controllers/listingPerformanceController.js
// PROJECT: Rotavo Motors
// =============================================================
