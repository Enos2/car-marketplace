// =============================================================
// FILE: backend/src/controllers/sellerController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public seller profile reads + own profile update + seller
//   dashboard analytics (spec §9) for Rotavo Motors. Public reads
//   never include internal fraud or moderation fields. The public profile
//   also carries "responsiveness" (for example "Usually replies within a
//   few hours"), only when the seller has enough answered enquiries and
//   replies within a day (services/responsivenessService.js); the numbers
//   behind it are not public. A seller can also set "away until <date>"
//   with a short note (services/awayService.js); the public profile shows it
//   until that day ends.
//   Privacy rules for these public reads: the seller's phone number is
//   NEVER in the public profile (signed-in buyers get it only through
//   GET /api/vehicles/:id/seller-contact, when the seller chose to share
//   it), and listings go through the same toPublic() as the main listing
//   search, so the full VIN, moderation notes and promotion details stay
//   private. The seller's own dashboard never includes anti-spam data or
//   photo fingerprints either, and the seller's own profile never carries the
//   private verification record (the administrators' review notes, who
//   reviewed it, the documents): the verification page has its own endpoint
//   (GET /api/sellers/me/verification) that shows only what the seller may see.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const Vehicle = require('../models/Vehicle');
const Inquiry = require('../models/Inquiry');
const Viewing = require('../models/Viewing');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { sellerSummary } = require('./reviewController');
const { toPublic, stripImages } = require('./vehicleController')._internal;
const { forSeller } = require('./inquiryController')._internal;
const { checkQuota } = require('../services/storageQuotaService');
const { responseStats } = require('../services/leadService');
const { responsiveness } = require('../services/responsivenessService');
const { parseAway, publicAway } = require('../services/awayService');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

// -------- public reads ---------------------------------------

const getPublicSeller = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const user = await User.findById(id)
    .select('name role verificationStatus contactPreferences')
    .lean();
  if (!user || user.role !== 'seller') throw ApiError.notFound('Seller not found');

  const profile = await SellerProfile.findOne({ user: id }).lean();
  if (!profile) throw ApiError.notFound('Seller profile not found');

  const cp = user.contactPreferences || {};
  const rating = await sellerSummary(id);

  // How fast this seller usually answers (last 90 days); a failure just hides the line.
  let reply = null;
  try {
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const answered = await Inquiry.find({ seller: id, createdAt: { $gte: since }, firstRespondedAt: { $ne: null } })
      .select('createdAt firstRespondedAt')
      .sort({ createdAt: -1 })
      .limit(300)
      .lean();
    reply = responsiveness(responseStats(answered));
  } catch {
    reply = null;
  }

  res.json({
    data: {
      rating: { average: rating.average, count: rating.count },
      responsiveness: reply,
      away: publicAway(profile),
      id: user._id,
      name: user.name,
      role: user.role,
      verificationStatus: user.verificationStatus,
      sellerType: profile.sellerType,
      businessName: profile.businessName,
      about: profile.about,
      location: profile.location,
      publicEmail: cp.showEmail ? profile.publicEmail : '',
      whatsappEnabled: !!cp.whatsappEnabled,
    },
  });
});

const getPublicSellerVehicles = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const p = parsePagination(req.query);

  // Internal fraud fingerprints and moderation notes are never public.
  const filter = { seller: id, status: 'published' };
  const [items, total] = await Promise.all([
    Vehicle.find(filter)
      .select('-flags -moderation -images.sha256 -images.phash -images.storageKey')
      .sort({ publishedAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .lean(),
    Vehicle.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map(toPublic), total, p));
});

// -------- own profile ----------------------------------------

/** The seller's own profile without the private verification record. */
function ownProfile(profile) {
  if (!profile) return profile;
  const o = typeof profile.toObject === 'function' ? profile.toObject() : { ...profile };
  delete o.verification;
  return o;
}

const getMyProfile = asyncHandler(async (req, res) => {
  const [profile, user] = await Promise.all([
    SellerProfile.findOne({ user: req.userId }).lean(),
    User.findById(req.userId).select('contactPreferences').lean(),
  ]);
  // The seller's own sharing choices travel with the profile so the settings
  // page can show them (showPhone, showEmail, whatsappEnabled, ...).
  const contactPreferences = (user && user.contactPreferences) || {};
  res.json({ data: profile ? { ...ownProfile(profile), contactPreferences } : { contactPreferences } });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const allowed = ['sellerType', 'businessName', 'location', 'about', 'publicEmail', 'publicPhone'];
  const update = {};
  for (const k of allowed) {
    if (req.body[k] !== undefined) update[k] = req.body[k];
  }
  // Away mode (a date and a short note); invalid values are rejected with 400.
  Object.assign(update, parseAway(req.body, new Date()));

  const profile = await SellerProfile.findOneAndUpdate(
    { user: req.userId },
    { $set: update },
    { new: true, upsert: true }
  );

  if (req.body.contactPreferences && typeof req.body.contactPreferences === 'object') {
    const cp = req.body.contactPreferences;
    const cpAllowed = [
      'allowEnquiries',
      'showEmail',
      'showPhone',
      'whatsappEnabled',
      'emailNotifications',
    ];
    const cpUpdate = {};
    for (const k of cpAllowed) {
      if (cp[k] !== undefined) cpUpdate[`contactPreferences.${k}`] = !!cp[k];
    }
    if (Object.keys(cpUpdate).length > 0) {
      await User.updateOne({ _id: req.userId }, { $set: cpUpdate });
    }
  }

  res.json({ data: ownProfile(profile) });
});

// -------- dashboard analytics (spec §9) ----------------------

const getMyStats = asyncHandler(async (req, res) => {
  const sellerId = req.userId;

  // Counts by listing status
  const [
    totalListings,
    drafts,
    pending,
    published,
    sold,
    totalViewsResult,
    totalFavoritesResult,
    totalEnquiries,
    totalViewings,
    pendingViewings,
  ] = await Promise.all([
    Vehicle.countDocuments({ seller: sellerId }),
    Vehicle.countDocuments({ seller: sellerId, status: 'draft' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'pending' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'published' }),
    Vehicle.countDocuments({ seller: sellerId, status: 'sold' }),
    Vehicle.aggregate([
      { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
      { $group: { _id: null, total: { $sum: '$stats.views' } } },
    ]),
    Vehicle.aggregate([
      { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
      { $group: { _id: null, total: { $sum: '$stats.favorites' } } },
    ]),
    Inquiry.countDocuments({ seller: sellerId }),
    Viewing.countDocuments({ seller: sellerId }),
    Viewing.countDocuments({
      seller: sellerId,
      bookingStatus: { $nin: ['completed', 'cancelled-by-buyer', 'cancelled-by-seller', 'cancelled-by-admin'] },
    }),
  ]);

  // Top 5 most-viewed listings
  const topListings = await Vehicle.find({ seller: sellerId })
    .sort({ 'stats.views': -1 })
    .limit(5)
    .select('make model year priceAmount priceCurrency stats images status')
    .lean();

  // Recent enquiries (last 5)
  const recentEnquiries = await Inquiry.find({ seller: sellerId })
    .sort({ createdAt: -1 })
    .limit(5)
    .populate('vehicle', 'make model year')
    .lean();

  // Lead management: response speed (last 90 days) and follow-ups
  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const [recentLeads, newLeads, dueFollowUps] = await Promise.all([
    Inquiry.find({ seller: sellerId, createdAt: { $gte: since } }).select('createdAt firstRespondedAt').limit(2000).lean(),
    Inquiry.countDocuments({ seller: sellerId, status: 'new' }),
    Inquiry.countDocuments({ seller: sellerId, status: { $ne: 'closed' }, followUpAt: { $lte: new Date() } }),
  ]);

  const [storageRow] = await Vehicle.aggregate([
    { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
    { $unwind: '$images' },
    { $group: { _id: null, bytes: { $sum: '$images.sizeBytes' } } },
  ]);
  const storage = checkQuota({
    usedBytes: storageRow ? storageRow.bytes : 0,
    incomingBytes: 0,
    limitMb: env.MAX_USER_STORAGE_MB,
    role: req.user.role,
  });

  res.json({
    data: {
      storage: { usedBytes: storage.usedBytes, limitBytes: storage.limitBytes },
      leads: { new: newLeads, followUpsDue: dueFollowUps, responseTime: responseStats(recentLeads), windowDays: 90 },
      listings: {
        total: totalListings,
        draft: drafts,
        pending,
        published,
        sold,
      },
      engagement: {
        views: totalViewsResult[0]?.total || 0,
        favorites: totalFavoritesResult[0]?.total || 0,
        enquiries: totalEnquiries,
      },
      viewings: {
        total: totalViewings,
        active: pendingViewings,
      },
      topListings: topListings.map((v) => ({ ...v, images: stripImages(v.images) })),
      recentEnquiries: recentEnquiries.map(forSeller),
    },
  });
});

module.exports = {
  getPublicSeller,
  getPublicSellerVehicles,
  getMyProfile,
  updateMyProfile,
  getMyStats,
  _internal: { ownProfile },
};

// =============================================================
// END OF FILE: backend/src/controllers/sellerController.js
// PROJECT: Rotavo Motors
// =============================================================