// =============================================================
// FILE: backend/src/controllers/favoriteController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A signed-in user's saved cars (spec §12).
//     GET    /api/favorites                     the list
//     PUT    /api/favorites/:vehicleId/target   "tell me at this price"
//     DELETE /api/favorites/:vehicleId/target   stop watching for a price
//
//   Each vehicle goes through the same public-safe view as the
//   public vehicle pages (toPublic), so a buyer never receives the
//   internal fraud flags, the advisory risk score, moderation notes,
//   or photo fingerprints and storage keys.
//
//   Each saved car also carries two buyer-only extras: `myTarget` (the
//   price they asked to be told about, and when it was reached) and
//   `sinceSaved` (the price when they saved it and how it moved).
//   Setting a target again starts a fresh watch.
// =============================================================

'use strict';

const Favorite = require('../models/Favorite');
const Vehicle = require('../models/Vehicle');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { cleanTarget, savedChange, publicTarget } = require('../services/targetPrice');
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
    .map((f) => ({
      ...toPublic(f.vehicle),
      myTarget: publicTarget(f),
      sinceSaved: savedChange(f, f.vehicle),
    }));

  res.json(paginatedResponse(data, total, p));
});

const setTarget = asyncHandler(async (req, res) => {
  const fav = await Favorite.findOne({ user: req.userId, vehicle: req.params.vehicleId });
  if (!fav) throw ApiError.notFound('Save this car first');
  const vehicle = await Vehicle.findOne({ _id: req.params.vehicleId, status: 'published' }).select('priceAmount priceCurrency');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  const target = cleanTarget(req.body.amount, vehicle);
  fav.targetAmount = target.amount;
  fav.targetCurrency = target.currency;
  fav.targetNotifiedAt = null;
  await fav.save();
  res.json({ data: publicTarget(fav) });
});

const clearTarget = asyncHandler(async (req, res) => {
  const out = await Favorite.updateOne(
    { user: req.userId, vehicle: req.params.vehicleId },
    { $set: { targetAmount: 0, targetNotifiedAt: null } }
  );
  if (!out.matchedCount) throw ApiError.notFound('Save this car first');
  res.json({ data: null });
});

module.exports = { listMyFavorites, setTarget, clearTarget };

// =============================================================
// END OF FILE: backend/src/controllers/favoriteController.js
// PROJECT: Rotavo Motors
// =============================================================