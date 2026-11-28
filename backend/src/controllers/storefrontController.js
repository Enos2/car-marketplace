// =============================================================
// FILE: backend/src/controllers/storefrontController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Short public addresses for seller profiles.
//     PUT /api/sellers/me/slug        choose my address  { slug }
//     GET /api/sellers/me/slug        my address + a suggestion
//     GET /api/sellers/by-slug/:slug  public profile by address
//   The public profile is the same one served at /api/sellers/:id, so
//   nothing extra is exposed. Addresses are unique; a taken address
//   returns 409. Changing it frees the old one.
// =============================================================

'use strict';

const SellerProfile = require('../models/SellerProfile');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const slugs = require('../services/slugService');
const { getPublicSeller } = require('./sellerController');

const getMySlug = asyncHandler(async (req, res) => {
  const p = await SellerProfile.findOne({ user: req.userId }).select('slug businessName').lean();
  res.json({ data: { slug: (p && p.slug) || '', suggestion: p && !p.slug ? slugs.suggestSlug(p.businessName) : '' } });
});

const setMySlug = asyncHandler(async (req, res) => {
  const slug = slugs.validateSlug(req.body.slug);
  try {
    const p = await SellerProfile.findOneAndUpdate(
      { user: req.userId },
      { $set: { slug } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).select('slug');
    res.json({ data: { slug: p.slug } });
  } catch (err) {
    if (err && err.code === 11000) throw ApiError.conflict('That address is already taken').withCode('SLUG_TAKEN');
    throw err;
  }
});

const getSellerBySlug = asyncHandler(async (req, res, next) => {
  let slug;
  try {
    slug = slugs.validateSlug(req.params.slug);
  } catch {
    throw ApiError.notFound('Seller not found');
  }
  const p = await SellerProfile.findOne({ slug }).select('user').lean();
  if (!p) throw ApiError.notFound('Seller not found');
  req.params.id = String(p.user);
  return getPublicSeller(req, res, next);
});

module.exports = { getMySlug, setMySlug, getSellerBySlug };

// =============================================================
// END OF FILE: backend/src/controllers/storefrontController.js
// PROJECT: Rotavo Motors
// =============================================================
