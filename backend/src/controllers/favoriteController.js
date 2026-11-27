// =============================================================
// FILE: backend/src/controllers/favoriteController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   List a signed-in user's favorites (spec §12).
//
//   Each vehicle goes through the same public-safe view as the
//   public vehicle pages (toPublic), so a buyer never receives the
//   internal fraud flags, the advisory risk score, moderation notes,
//   or photo fingerprints and storage keys.
// =============================================================

'use strict';

const Favorite = require('../models/Favorite');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { _internal: { toPublic } } = require('./vehicleController');

const listMyFavorites = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);

  const [items, total] = await Promise.all([
    Favorite.find({ user: req.userId })
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('vehicle')
      .lean(),
    Favorite.countDocuments({ user: req.userId }),
  ]);

  // Only return vehicles that still exist and are published
  const data = items
    .filter((f) => f.vehicle && f.vehicle.status === 'published')
    .map((f) => toPublic(f.vehicle));

  res.json(paginatedResponse(data, total, p));
});

module.exports = { listMyFavorites };

// =============================================================
// END OF FILE: backend/src/controllers/favoriteController.js
// =============================================================
