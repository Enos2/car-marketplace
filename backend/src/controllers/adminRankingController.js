// =============================================================
// FILE: backend/src/controllers/adminRankingController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Administrator tools to check the "Best match" ranking
//   (services/rankingRules.js).
//
//   GET /api/admin/ranking
//     how the live listings are spread across ten score bands, how many
//     have never been scored, when the last score was written, and the
//     top 10 listings by score. Counts and listing labels only.
//   GET /api/admin/ranking/:id
//     the full breakdown of one listing (services/rankingReport.js
//     explain), including the fraud-risk effects that sellers never see,
//     and whether the stored score is out of date.
//   Read-only. Admin routes already require a signed-in administrator.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { fillBuckets, explain } = require('../services/rankingReport');

const TOP = 10;

const getOverview = asyncHandler(async (req, res) => {
  const live = { status: 'published', deletedAt: null };
  const [bands, live_, neverScored, latest, top] = await Promise.all([
    Vehicle.aggregate([
      { $match: live },
      { $group: { _id: { $multiply: [{ $floor: { $divide: ['$rankScore', 10] } }, 10] }, count: { $sum: 1 } } },
    ]),
    Vehicle.countDocuments({ status: 'published' }),
    Vehicle.countDocuments({ status: 'published', rankUpdatedAt: null }),
    Vehicle.findOne({ status: 'published', rankUpdatedAt: { $ne: null } }).sort({ rankUpdatedAt: -1 }).select('rankUpdatedAt').lean(),
    Vehicle.find({ status: 'published' }).sort({ rankScore: -1, _id: -1 }).limit(TOP).select('year make model rankScore featured').lean(),
  ]);
  res.json({
    data: {
      live: live_,
      neverScored,
      lastScoredAt: latest ? latest.rankUpdatedAt : null,
      bands: fillBuckets(bands),
      top: top.map((v) => ({ _id: v._id, label: [v.year, v.make, v.model].filter(Boolean).join(' '), score: v.rankScore, featured: !!v.featured })),
    },
  });
});

const getListingRanking = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const vehicle = await Vehicle.findById(id)
    .select('seller status year make model images description vin features location stats publishedAt createdAt featured flags rankScore rankUpdatedAt')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  const seller = await User.findById(vehicle.seller).select('verificationStatus').lean();
  res.json({
    data: {
      vehicle: { _id: vehicle._id, label: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' '), status: vehicle.status },
      ...explain(vehicle, { sellerVerified: !!seller && seller.verificationStatus === 'verified' }),
    },
  });
});

module.exports = { getOverview, getListingRanking };

// =============================================================
// END OF FILE: backend/src/controllers/adminRankingController.js
// PROJECT: Rotavo Motors
// =============================================================
