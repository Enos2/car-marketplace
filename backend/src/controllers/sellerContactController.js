// =============================================================
// FILE: backend/src/controllers/sellerContactController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/vehicles/:id/seller-contact
//   Shows the seller's phone (and whether WhatsApp is on) to a SIGNED-IN
//   buyer, only when the seller chose to share it. Reasons for sign-in
//   and a rate limit: public pages never carry a phone number, so scrapers
//   cannot harvest them in bulk.
//   Answers { available: false } (not an error) when the listing is not
//   live, the seller is not active, the two people have blocked each other,
//   the viewer is the seller, or the seller shares nothing. The answer is
//   never cached.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const asyncHandler = require('../utils/asyncHandler');
const { blockState } = require('../services/blockService');
const { buildContact } = require('../services/sellerContactService');

const NONE = { available: false };

const getSellerContact = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');

  const vehicle = await Vehicle.findById(req.params.id).select('seller status').lean();
  if (!vehicle || vehicle.status !== 'published') return res.json({ data: NONE });

  const sellerId = String(vehicle.seller);
  if (sellerId === String(req.userId)) return res.json({ data: NONE });

  const seller = await User.findById(sellerId).select('status contactPreferences').lean();
  if (!seller || seller.status !== 'active') return res.json({ data: NONE });

  const blocks = await blockState(req.userId, sellerId);
  if (blocks.byMe || blocks.byThem) return res.json({ data: NONE });

  const profile = await SellerProfile.findOne({ user: sellerId }).select('publicPhone').lean();
  return res.json({ data: buildContact(seller, profile) });
});

module.exports = { getSellerContact };

// =============================================================
// END OF FILE: backend/src/controllers/sellerContactController.js
// PROJECT: Rotavo Motors
// =============================================================
