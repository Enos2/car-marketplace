// =============================================================
// FILE: backend/src/controllers/listingPerformanceController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/vehicles/mine/:id/performance
//   How one of the seller's own listings is doing: views, saves,
//   enquiries, offers, rates and plain tips (rules in
//   services/listingPerformance.js), plus its "Best match" standing: score,
//   position among live listings, breakdown and the fixes that would lift
//   it most (services/rankingInsight.js; never the fraud-risk score).
//   Only the owner (or an admin) can open it. Counts only: no buyer names
//   or contact details are returned.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const Favorite = require('../models/Favorite');
const Inquiry = require('../models/Inquiry');
const Offer = require('../models/Offer');
const User = require('../models/User');
const rankingInsight = require('../services/rankingInsight');
const perf = require('../services/listingPerformance');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

const getPerformance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const vehicle = await Vehicle.findById(id)
    .select('seller status year make model stats publishedAt createdAt expiresAt promotedUntil images description vin features location flags featured rankScore')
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

  const live = vehicle.status === 'published';
  const [seller, ahead, total] = await Promise.all([
    User.findById(vehicle.seller).select('verificationStatus').lean(),
    live ? Vehicle.countDocuments({ status: 'published', rankScore: { $gt: vehicle.rankScore || 0 } }) : null,
    live ? Vehicle.countDocuments({ status: 'published' }) : null,
  ]);
  const ranking = rankingInsight.buildRanking({
    vehicle,
    sellerVerified: !!seller && seller.verificationStatus === 'verified',
    ahead,
    total,
  });
  res.json({
    data: {
      vehicle: { _id: vehicle._id, label: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' '), status: vehicle.status },
      ...out,
      ranking,
    },
  });
});

module.exports = { getPerformance };

// =============================================================
// END OF FILE: backend/src/controllers/listingPerformanceController.js
// PROJECT: Rotavo Motors
// =============================================================
