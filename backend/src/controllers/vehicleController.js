// =============================================================
// FILE: backend/src/controllers/vehicleController.js
// =============================================================
// Purpose:
//   Vehicle listing endpoints for Rotavo Motors. Public reads
//   (list, detail), seller-scoped writes (create, update, delete,
//   submit), image upload/delete, favourite toggle.
//
//   Security rules enforced here:
//     - Sellers can only write the fields in WRITABLE_FIELDS. They
//       can never set status, featured, stats, moderation, flags,
//       images, seller or publication dates (mass-assignment guard).
//     - Ownership is checked on every write. Admins are the only
//       exception for edit/delete.
//     - Editing a "material" field of a live listing sends it back
//       to review, so a buyer is never shown details that no
//       moderator has seen.
//     - Uploaded photos are fingerprinted. A photo already used by a
//       different seller flags the listing for moderators.
//     - A failed upload cleans up every file it already stored.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const Favorite = require('../models/Favorite');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const imageService = require('../services/imageService');

// ---------- field policy -------------------------------------
const WRITABLE_FIELDS = [
  'make', 'model', 'trim', 'year',
  'priceAmount', 'priceCurrency', 'negotiable',
  'mileage', 'mileageUnit',
  'condition', 'bodyType', 'fuelType', 'transmission',
  'location', 'description', 'features',
];

// Changing any of these on a live listing requires a fresh review.
const MATERIAL_FIELDS = [
  'make', 'model', 'trim', 'year', 'mileage', 'mileageUnit',
  'condition', 'bodyType', 'fuelType', 'transmission',
  'description', 'features',
];

// Listings in these states can no longer be edited.
const LOCKED_STATUSES = ['removed', 'sold'];

function pickWritable(body) {
  const out = {};
  for (const field of WRITABLE_FIELDS) {
    if (body && Object.prototype.hasOwnProperty.call(body, field)) {
      out[field] = body[field];
    }
  }
  if (out.location && typeof out.location === 'object') {
    out.location = {
      country: out.location.country,
      county: out.location.county,
      city: out.location.city,
    };
  }
  return out;
}

function sameValue(a, b) {
  return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
}

function isOwnerOrAdmin(vehicle, req) {
  return String(vehicle.seller) === String(req.userId) || req.user.role === 'admin';
}

// ---------- query helpers ------------------------------------
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Query strings can repeat a key; always work with one plain string. */
function str(value, max = 80) {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function intOrNull(value) {
  const n = parseInt(str(value, 12), 10);
  return Number.isFinite(n) ? n : null;
}

function buildPublicFilter(query) {
  const filter = { status: 'published' };

  const make = str(query.make);
  const model = str(query.model);
  if (make) filter.make = new RegExp(`^${escapeRegex(make)}$`, 'i');
  if (model) filter.model = new RegExp(`^${escapeRegex(model)}$`, 'i');

  const bodyType = str(query.bodyType);
  const fuelType = str(query.fuelType);
  const transmission = str(query.transmission);
  const condition = str(query.condition);
  const county = str(query.county);
  if (bodyType) filter.bodyType = bodyType;
  if (fuelType) filter.fuelType = fuelType;
  if (transmission) filter.transmission = transmission;
  if (condition) filter.condition = condition;
  if (county) filter['location.county'] = county;

  // Only listings an administrator has curated as featured (Home page rail).
  if (str(query.featured, 5) === 'true') filter.featured = true;

  const ranges = [
    ['year', 'minYear', 'maxYear'],
    ['priceAmount', 'minPrice', 'maxPrice'],
    ['mileage', 'minMileage', 'maxMileage'],
  ];
  for (const [field, minKey, maxKey] of ranges) {
    const min = intOrNull(query[minKey]);
    const max = intOrNull(query[maxKey]);
    if (min !== null || max !== null) {
      filter[field] = {};
      if (min !== null) filter[field].$gte = min;
      if (max !== null) filter[field].$lte = max;
    }
  }
  return filter;
}

function buildSort(query) {
  const map = {
    newest: { publishedAt: -1, createdAt: -1 },
    'price-asc': { priceAmount: 1 },
    'price-desc': { priceAmount: -1 },
    mileage: { mileage: 1 },
  };
  return map[str(query.sort, 20)] || map.newest;
}

/** Strip internal fraud fingerprints and flags from public responses. */
function toPublic(vehicle) {
  const v = { ...vehicle };
  delete v.flags;
  delete v.moderation;
  if (Array.isArray(v.images)) {
    v.images = v.images.map((img) => {
      const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
      return rest;
    });
  }
  return v;
}

// ---------- public reads -------------------------------------
const listVehicles = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = buildPublicFilter(req.query);
  const sort = buildSort(req.query);

  const q = str(req.query.q, 100);
  if (q) filter.$text = { $search: q };

  const [items, total] = await Promise.all([
    Vehicle.find(filter)
      .sort(sort)
      .skip(p.skip)
      .limit(p.limit)
      .populate('seller', 'name role verificationStatus')
      .lean(),
    Vehicle.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map(toPublic), total, p));
});

const getVehicleById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const vehicle = await Vehicle.findOne({ _id: id, status: 'published' })
    .populate('seller', 'name role verificationStatus')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  Vehicle.updateOne({ _id: id }, { $inc: { 'stats.views': 1 } }).catch(() => {});
  res.json({ data: toPublic(vehicle) });
});

// ---------- seller writes ------------------------------------
const createVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.create({
    ...pickWritable(req.body),
    seller: req.userId,
    status: 'draft',
  });
  res.status(201).json({ data: vehicle });
});

const updateVehicle = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!isOwnerOrAdmin(vehicle, req)) throw ApiError.forbidden('Not your listing');
  if (LOCKED_STATUSES.includes(vehicle.status)) {
    throw ApiError.badRequest('This listing can no longer be edited');
  }

  const changes = pickWritable(req.body);

  const materialChange = MATERIAL_FIELDS.some(
    (f) => f in changes && !sameValue(changes[f], vehicle[f])
  );

  Object.assign(vehicle, changes);

  let sentBackToReview = false;
  if (
    materialChange &&
    req.user.role !== 'admin' &&
    ['published', 'approved'].includes(vehicle.status)
  ) {
    vehicle.status = 'pending';
    vehicle.publishedAt = null;
    sentBackToReview = true;
  }

  await vehicle.save();
  res.json({ data: vehicle, requiresReview: sentBackToReview });
});

const deleteVehicle = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!isOwnerOrAdmin(vehicle, req)) throw ApiError.forbidden('Not your listing');

  // Soft delete: keep the record (and its photos) so moderators can
  // restore it and audit trails stay intact. Photos are purged later.
  vehicle.deletedAt = new Date();
  vehicle.status = 'removed';
  vehicle.featured = false;
  await vehicle.save();
  res.json({ ok: true });
});

const submitForReview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (String(vehicle.seller) !== String(req.userId)) {
    throw ApiError.forbidden('Not your listing');
  }

  if (vehicle.status !== 'draft' && vehicle.status !== 'rejected') {
    throw ApiError.badRequest('Listing cannot be submitted in its current state');
  }
  if (!vehicle.images || vehicle.images.length === 0) {
    throw ApiError.badRequest('Add at least one image before submitting');
  }

  vehicle.status = 'pending';
  await vehicle.save();
  res.json({ data: vehicle });
});

// ---------- images -------------------------------------------
async function flagDuplicatePhotos(vehicle, processed) {
  const hashes = processed.map((p) => p.sha256);
  const phashes = processed.map((p) => p.phash);

  const matches = await Vehicle.find({
    _id: { $ne: vehicle._id },
    seller: { $ne: vehicle.seller },
    $or: [{ 'images.sha256': { $in: hashes } }, { 'images.phash': { $in: phashes } }],
  })
    .select('_id')
    .limit(10)
    .lean();

  if (matches.length === 0) return;
  vehicle.flags = vehicle.flags || {};
  vehicle.flags.duplicateImage = true;
  const existing = new Set((vehicle.flags.duplicateOf || []).map(String));
  for (const m of matches) existing.add(String(m._id));
  vehicle.flags.duplicateOf = [...existing];
}

const uploadImages = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!isOwnerOrAdmin(vehicle, req)) throw ApiError.forbidden('Not your listing');
  if (LOCKED_STATUSES.includes(vehicle.status)) {
    throw ApiError.badRequest('This listing can no longer be edited');
  }

  if (!req.files || req.files.length === 0) {
    throw ApiError.badRequest('No files uploaded');
  }
  if (vehicle.images.length + req.files.length > env.MAX_VEHICLE_IMAGES) {
    throw ApiError.badRequest(`A listing can have at most ${env.MAX_VEHICLE_IMAGES} photos`);
  }

  const processed = [];
  try {
    for (const file of req.files) {
      processed.push(await imageService.processVehicleImage(file.buffer));
    }
  } catch (err) {
    // One bad file cancels the batch; remove the ones already stored.
    await Promise.all(processed.map((p) => imageService.deleteVehicleImage(p.storageKey)));
    throw err;
  }

  const hadImages = vehicle.images.length > 0;
  const startOrder = vehicle.images.length;
  vehicle.images.push(
    ...processed.map((p, i) => ({
      storageKey: p.storageKey,
      url: p.url,
      thumbUrl: p.thumbUrl,
      width: p.width,
      height: p.height,
      sizeBytes: p.sizeBytes,
      mimeType: p.mimeType,
      sha256: p.sha256,
      phash: p.phash,
      isPrimary: !hadImages && i === 0,
      order: startOrder + i,
    }))
  );

  try {
    await flagDuplicatePhotos(vehicle, processed);

    if (req.user.role !== 'admin' && ['published', 'approved'].includes(vehicle.status)) {
      vehicle.status = 'pending';
      vehicle.publishedAt = null;
    }
    await vehicle.save();
  } catch (err) {
    await Promise.all(processed.map((p) => imageService.deleteVehicleImage(p.storageKey)));
    throw err;
  }

  res.status(201).json({ data: vehicle.images, status: vehicle.status });
});

const deleteImage = asyncHandler(async (req, res) => {
  const { id, imageId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(imageId)) throw ApiError.badRequest('Invalid image id');

  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!isOwnerOrAdmin(vehicle, req)) throw ApiError.forbidden('Not your listing');
  if (LOCKED_STATUSES.includes(vehicle.status)) {
    throw ApiError.badRequest('This listing can no longer be edited');
  }

  const img = vehicle.images.id(imageId);
  if (!img) throw ApiError.notFound('Image not found');

  const storageKey = img.storageKey;
  const wasPrimary = img.isPrimary;
  img.deleteOne();
  if (wasPrimary && vehicle.images.length > 0) {
    vehicle.images[0].isPrimary = true;
  }
  await vehicle.save();

  // Remove the file only after the database change succeeded.
  await imageService.deleteVehicleImage(storageKey);
  res.json({ data: vehicle.images });
});

// ---------- favourites ---------------------------------------
const toggleFavorite = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findOne({ _id: id, status: 'published' }).select('_id');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  const existing = await Favorite.findOneAndDelete({ user: req.userId, vehicle: id });
  if (existing) {
    await Vehicle.updateOne({ _id: id }, { $inc: { 'stats.favorites': -1 } });
    return res.json({ favorited: false });
  }

  try {
    await Favorite.create({ user: req.userId, vehicle: id });
    await Vehicle.updateOne({ _id: id }, { $inc: { 'stats.favorites': 1 } });
  } catch (err) {
    // Two quick taps can race; the unique index makes the second one a no-op.
    if (err && err.code !== 11000) throw err;
  }
  res.json({ favorited: true });
});

module.exports = {
  listVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  submitForReview,
  uploadImages,
  deleteImage,
  toggleFavorite,
  // exported for tests and other controllers
  _internal: { pickWritable, buildPublicFilter, toPublic },
};

// =============================================================
// END OF FILE: backend/src/controllers/vehicleController.js
// =============================================================
