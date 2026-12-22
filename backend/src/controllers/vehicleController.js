// =============================================================
// FILE: backend/src/controllers/vehicleController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Vehicle listing endpoints for Rotavo Motors. Public reads
//   (list, detail, side-by-side compare), seller-scoped writes
//   (create, update, delete, submit), image upload/delete, favourite
//   toggle.
//
//   Compare: GET /api/vehicles/compare?ids=a,b,c takes 2 to 4 live
//   listings and returns them in the order asked, any ids that are
//   no longer available, and highlights (lowest price, lowest
//   mileage, newest year). Price is only highlighted when every car
//   is priced in the same currency.
//
//   Similar: GET /api/vehicles/:id/similar returns up to 6 other
//   live listings ranked by how alike they are (make, model, body
//   type, price, year, fuel, county), same currency only.
//
//   Price drops: ?priceDrop=true lists only cars whose price was lowered in
//   the last 14 days (priceDroppedAt, set on save, see services/priceDrop.js).
//
//   Sorting: ?sort=newest (default), best, price-asc, price-desc, mileage.
//   "best" uses the stored rankScore (services/rankingRules.js); promoted
//   listings still lead page 1 of newest and best.
//
//   Own listing: GET /api/vehicles/mine/:id returns the seller's own
//   listing in any status (drafts too) with the full VIN, for the edit page.
//
//   Promotion: POST/DELETE /api/vehicles/:id/promote. A seller promotes a live
//   listing for a few days; it is shown first on page 1 of the default
//   search, labelled "promoted" (rules in promotionRules). One atomic update
//   starts it and a count afterwards enforces the per-seller limit.
//
//   VIN: sellers may add a VIN or chassis number (validated by
//   vinService). Public responses only carry vinMasked; the full value
//   is for the seller and moderators. Changing it re-opens review.
//
//   Alerts and risk: lowering the price of a live listing alerts the
//   buyers who favourited it. Submitting a listing for review stores
//   an advisory risk score for moderators (listingRiskService).
//   Sellers never receive that score, the fraud flags, or photo
//   fingerprints and storage keys: every seller-facing response goes
//   through forOwner()/stripImages().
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
const quota = require('../services/storageQuotaService');
const lifecycle = require('../services/listingLifecycleService');
const priceInsight = require('../services/priceInsightService');
const sale = require('../services/saleStatusService');
const { orderPhotos } = require('../services/photoOrderService');
const vehicleHistory = require('../services/vehicleHistoryService');
const team = require('../services/teamService');
const Inquiry = require('../models/Inquiry');
const viewTracking = require('../services/viewTrackingService');
const { notify } = require('../services/notificationService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const imageService = require('../services/imageService');
const { notifyPriceDrop } = require('../services/alertService');
const { assessAndStore } = require('../services/listingRiskService');
const vinService = require('../services/vinService');
const promo = require('../services/promotionRules');
const audit = require('../services/auditService');
const { BADGE_DAYS } = require('../services/priceDrop');

const COMPARE_MIN = 2;
const COMPARE_MAX = 4;
const MILES_TO_KM = 1.609344;

// ---------- field policy -------------------------------------
const WRITABLE_FIELDS = [
  'make', 'model', 'trim', 'vin', 'year',
  'priceAmount', 'priceCurrency', 'negotiable',
  'mileage', 'mileageUnit',
  'condition', 'bodyType', 'fuelType', 'transmission',
  'location', 'description', 'features', 'history',
];

// Changing any of these on a live listing requires a fresh review.
const MATERIAL_FIELDS = [
  'make', 'model', 'trim', 'vin', 'year', 'mileage', 'mileageUnit',
  'condition', 'bodyType', 'fuelType', 'transmission',
  'description', 'features', 'history',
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
  if ('vin' in out) out.vin = vinService.cleanVin(out.vin);
  if ('history' in out) out.history = vehicleHistory.cleanHistory(out.history);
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

  // Only listings whose price was lowered in the last 14 days ("Price drops").
  if (str(query.priceDrop, 5) === 'true') {
    filter.priceDroppedAt = { $gte: new Date(Date.now() - BADGE_DAYS * 24 * 60 * 60 * 1000) };
  }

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
    best: { rankScore: -1, _id: -1 },
  };
  return map[str(query.sort, 20)] || map.newest;
}

/** Strip internal fraud fingerprints and flags from public responses. */
function toPublic(vehicle) {
  const v = { ...vehicle };
  delete v.flags;
  delete v.moderation;
  delete v.promotedUntil;
  delete v.promotedAt;
  // Internal bookkeeping for reminder emails: no use to a buyer.
  delete v.expiryReminderSentAt;
  delete v.promoReminderSentAt;
  // The public only sees a masked VIN, so nobody can copy it into a fake listing.
  if (v.vin) v.vinMasked = vinService.mask(v.vin);
  delete v.vin;
  if (Array.isArray(v.images)) {
    v.images = v.images.map((img) => {
      const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
      return rest;
    });
  }
  return v;
}

/** Photos without the fraud fingerprints and internal storage key. */
function stripImages(images) {
  if (!Array.isArray(images)) return [];
  return images.map((img) => {
    const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
    return rest;
  });
}

/**
 * What a seller may see of their OWN listing. Moderation reasons stay
 * (they explain a rejection), but the fraud flags and risk score do
 * not: showing them would teach scammers how to stay under the limits.
 */
function forOwner(vehicle) {
  const v = vehicle && typeof vehicle.toObject === 'function' ? vehicle.toObject() : { ...vehicle };
  delete v.flags;
  v.images = stripImages(v.images);
  return v;
}

// ---------- own listings -------------------------------------
const MINE_STATUSES = ['draft', 'pending', 'approved', 'published', 'reserved', 'sold', 'rejected', 'expired'];

/** GET /api/vehicles/mine?status=&page=&limit= : the signed-in seller's own listings, newest first. */
const listMyVehicles = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const dealerId = await team.resolveDealer(req, req.query.dealer);
  const filter = { seller: dealerId, status: { $ne: 'removed' } };
  if (typeof req.query.status === 'string' && MINE_STATUSES.includes(req.query.status)) {
    filter.status = req.query.status;
  }
  const [items, total] = await Promise.all([
    Vehicle.find(filter).sort({ updatedAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    Vehicle.countDocuments(filter),
  ]);
  res.json({
    ...paginatedResponse(items.map(forOwner), total, p),
    promotion: { days: env.PROMOTION_DAYS, maxActive: env.PROMOTION_MAX_ACTIVE },
  });
});

/**
 * GET /api/vehicles/mine/:id : one of the signed-in seller's own listings in any
 * status (drafts included), with the full VIN. Admins may open any listing.
 */
const getMyVehicle = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');
  res.json({ data: forOwner(vehicle) });
});

// ---------- public reads -------------------------------------
const listVehicles = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = buildPublicFilter(req.query);
  const sort = buildSort(req.query);

  const q = str(req.query.q, 100);
  if (q) filter.$text = { $search: q };

  // Promoted cars lead the default (newest) results when nobody is text-searching.
  const showPromoted = !q && str(req.query.sort, 20) !== 'price-asc' && str(req.query.sort, 20) !== 'price-desc' && str(req.query.sort, 20) !== 'mileage';
  const populateSeller = ['seller', 'name role verificationStatus'];
  let promoted = [];
  if (showPromoted) {
    promoted = await Vehicle.find({ ...filter, promotedUntil: { $gt: new Date() } })
      .sort({ promotedAt: -1 })
      .limit(promo.PROMOTED_SLOTS)
      .populate(...populateSeller)
      .lean();
  }

  const win = promo.windowFor(p.skip, p.limit, promoted.length);
  const regularFilter = promoted.length ? { ...filter, _id: { $nin: promoted.map((v) => v._id) } } : filter;
  const [regular, regularTotal] = await Promise.all([
    win.regularLimit > 0
      ? Vehicle.find(regularFilter).sort(sort).skip(win.regularSkip).limit(win.regularLimit)
        .populate(...populateSeller).lean()
      : [],
    Vehicle.countDocuments(regularFilter),
  ]);

  const lead = promoted.slice(win.promotedFrom, win.promotedTo).map((v) => ({ ...toPublic(v), promoted: true }));
  res.json(paginatedResponse([...lead, ...regular.map(toPublic)], regularTotal + promoted.length, p));
});

/**
 * Read the ids for a comparison from ?ids=a,b,c (or repeated ?ids=a&ids=b).
 * @returns {string[]} 2 to 4 unique, valid ObjectId strings, in request order
 */
function parseCompareIds(query) {
  const raw = query ? query.ids : undefined;
  const parts = (Array.isArray(raw) ? raw : [raw])
    .filter((x) => typeof x === 'string')
    .slice(0, 20) // never process an unbounded list
    .flatMap((s) => s.split(','))
    .map((s) => s.trim())
    .filter(Boolean);

  const unique = [...new Set(parts)];
  if (unique.length < COMPARE_MIN || unique.length > COMPARE_MAX) {
    throw ApiError.badRequest(`Choose between ${COMPARE_MIN} and ${COMPARE_MAX} vehicles to compare`);
  }
  if (!unique.every((id) => /^[a-f\d]{24}$/i.test(id))) {
    throw ApiError.badRequest('Invalid vehicle id');
  }
  return unique;
}

function mileageInKm(v) {
  const n = Number(v.mileage);
  if (!Number.isFinite(n)) return Infinity;
  return v.mileageUnit === 'mi' ? n * MILES_TO_KM : n;
}

/** Ids of every vehicle that ties for the best value; empty if all are equal. */
function bestIds(vehicles, valueOf, prefer) {
  const values = vehicles.map(valueOf).filter((n) => Number.isFinite(n));
  if (values.length < 2) return [];
  const best = prefer === 'min' ? Math.min(...values) : Math.max(...values);
  if (values.every((n) => n === best)) return [];
  return vehicles.filter((v) => valueOf(v) === best).map((v) => String(v._id));
}

/**
 * What stands out in a comparison. Price is only compared when every
 * car uses the same currency (we do not convert here).
 */
function buildHighlights(vehicles) {
  const sameCurrency = new Set(vehicles.map((v) => v.priceCurrency)).size <= 1;
  return {
    sameCurrency,
    lowestPrice: sameCurrency ? bestIds(vehicles, (v) => Number(v.priceAmount), 'min') : [],
    lowestMileage: bestIds(vehicles, mileageInKm, 'min'),
    newest: bestIds(vehicles, (v) => Number(v.year), 'max'),
  };
}

const compareVehicles = asyncHandler(async (req, res) => {
  const ids = parseCompareIds(req.query);

  const found = await Vehicle.find({ _id: { $in: ids }, status: 'published' })
    .populate('seller', 'name role verificationStatus')
    .lean();

  const byId = new Map(found.map((v) => [String(v._id), v]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
  const missing = ids.filter((id) => !byId.has(id));

  res.json({
    data: ordered.map(toPublic),
    missing,
    highlights: buildHighlights(ordered),
  });
});

/**
 * How alike two listings are, as a score (higher = more alike).
 * Make and model matter most, then body type, price closeness, year,
 * fuel and location. Pure function.
 */
function similarityScore(base, other) {
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase();
  let score = 0;
  if (same(base.make, other.make)) score += 3;
  if (same(base.make, other.make) && same(base.model, other.model)) score += 3;
  if (same(base.bodyType, other.bodyType)) score += 2;
  if (same(base.fuelType, other.fuelType)) score += 1;
  if (same(base.location && base.location.county, other.location && other.location.county)) score += 1;

  const yearGap = Math.abs(Number(base.year) - Number(other.year));
  if (yearGap <= 2) score += 2;
  else if (yearGap <= 5) score += 1;

  const p1 = Number(base.priceAmount);
  const p2 = Number(other.priceAmount);
  if (base.priceCurrency === other.priceCurrency && p1 > 0 && p2 > 0) {
    const gap = Math.abs(p1 - p2) / p1;
    if (gap <= 0.15) score += 2;
    else if (gap <= 0.3) score += 1;
  }
  return score;
}

const SIMILAR_LIMIT = 6;

const getSimilarVehicles = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const base = await Vehicle.findOne({ _id: id, status: 'published' })
    .select('make model year bodyType fuelType priceAmount priceCurrency location.county')
    .lean();
  if (!base) throw ApiError.notFound('Vehicle not found');

  // Same make, OR same body type at a similar price. Currency must match
  // because we do not convert here.
  const lowPrice = Math.floor(base.priceAmount * 0.7);
  const highPrice = Math.ceil(base.priceAmount * 1.3);
  const candidates = await Vehicle.find({
    _id: { $ne: base._id },
    status: 'published',
    priceCurrency: base.priceCurrency,
    $or: [
      { make: base.make },
      { bodyType: base.bodyType, priceAmount: { $gte: lowPrice, $lte: highPrice } },
    ],
  })
    .sort({ featured: -1, createdAt: -1 })
    .limit(40)
    .populate('seller', 'name role verificationStatus')
    .lean();

  const ranked = candidates
    .map((v) => ({ v, score: similarityScore(base, v) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, SIMILAR_LIMIT)
    .map((x) => toPublic(x.v));

  res.json({ data: ranked });
});


const getVehicleById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const vehicle = await Vehicle.findOne({ _id: id, status: { $in: sale.PUBLIC_DETAIL_STATUSES } })
    .populate('seller', 'name role verificationStatus')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  // One counted view per visitor per day; not the seller, not bots.
  viewTracking
    .shouldCount({
      vehicleId: id,
      sellerId: vehicle.seller && vehicle.seller._id,
      viewerId: req.userId,
      ip: req.ip,
      userAgent: req.get('user-agent'),
      secret: env.SESSION_SECRET,
    })
    .then((count) => (count ? Vehicle.updateOne({ _id: id }, { $inc: { 'stats.views': 1 } }) : null))
    .catch(() => {});
  res.json({ data: toPublic(vehicle) });
});

// POST /api/vehicles/:id/sale   { action: "reserve" | "unreserve" | "sold" }
// The seller marks a car reserved for a buyer, back on sale, or sold.
// One conditional update, so a double click cannot apply twice.
const setSaleStatus = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id).select('seller status year make model');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');

  const next = sale.nextSaleStatus(vehicle.status, req.body.action);
  const updated = await Vehicle.findOneAndUpdate(
    { _id: vehicle._id, status: vehicle.status },
    { $set: sale.fieldsFor(next) },
    { new: true }
  );
  if (!updated) throw ApiError.conflict('The listing changed. Refresh and try again.').withCode('INVALID_TRANSITION');

  if (next === 'sold') notifyListingSold(updated).catch(() => {});
  res.json({ data: forOwner(updated) });
});

// Tell people who saved the car or asked about it that it is gone.
async function notifyListingSold(vehicle) {
  const label = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');
  const [favs, asked] = await Promise.all([
    Favorite.find({ vehicle: vehicle._id }).select('user').limit(1000).lean(),
    Inquiry.find({ vehicle: vehicle._id, buyer: { $ne: null } }).select('buyer').limit(1000).lean(),
  ]);
  const ids = new Set([...favs.map((f) => String(f.user)), ...asked.map((i) => String(i.buyer))]);
  ids.delete(String(vehicle.seller));
  for (const uid of ids) {
    await notify(uid, {
      type: 'listing.sold',
      title: 'A car you were watching was sold',
      body: `${label} is no longer available.`,
      link: `/vehicles/${vehicle._id}`,
    });
  }
}

// GET /api/vehicles/:id/price-history   (public, published listings only)
const getPriceHistory = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findOne({ _id: req.params.id, status: 'published' })
    .select('+priceHistory priceAmount priceCurrency')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  const history = (vehicle.priceHistory || []).map((h) => ({ amount: h.amount, currency: h.currency, at: h.at }));
  res.json({ data: { history, summary: priceInsight.historySummary(history), current: { amount: vehicle.priceAmount, currency: vehicle.priceCurrency } } });
});

// GET /api/vehicles/:id/market   (public): price compared with similar listings
const getMarketInsight = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findOne({ _id: req.params.id, status: 'published' })
    .select('make model year priceAmount priceCurrency')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  const comparables = await Vehicle.find({
    _id: { $ne: vehicle._id },
    status: 'published',
    make: vehicle.make,
    model: vehicle.model,
    priceCurrency: vehicle.priceCurrency,
    year: { $gte: vehicle.year - 2, $lte: vehicle.year + 2 },
  })
    .select('priceAmount priceCurrency')
    .limit(200)
    .lean();
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ data: priceInsight.buildInsight(vehicle, comparables) });
});

// ---------- seller writes ------------------------------------
const createVehicle = asyncHandler(async (req, res) => {
  // Staff create listings under the dealer they work for.
  const dealerId = await team.resolveDealer(req, req.body && req.body.dealer);
  const vehicle = await Vehicle.create({
    ...pickWritable(req.body),
    seller: dealerId,
    status: 'draft',
  });
  res.status(201).json({ data: forOwner(vehicle) });
});

const updateVehicle = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findById(id).select('+priceHistory');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');
  if (LOCKED_STATUSES.includes(vehicle.status)) {
    throw ApiError.badRequest('This listing can no longer be edited');
  }

  const changes = pickWritable(req.body);
  const previousPrice = { priceAmount: vehicle.priceAmount, priceCurrency: vehicle.priceCurrency };

  const materialChange = MATERIAL_FIELDS.some((f) => {
    if (!(f in changes)) return false;
    // History is compared by meaning, so re-saving the same answers is not a change.
    if (f === 'history') return !vehicleHistory.sameHistory(changes.history, vehicle.history);
    return !sameValue(changes[f], vehicle[f]);
  });

  Object.assign(vehicle, changes);

  // Keep a record of price changes (shown to buyers as price history).
  vehicle.priceHistory = priceInsight.nextHistory(
    vehicle.priceHistory,
    { ...previousPrice, at: vehicle.publishedAt || vehicle.createdAt },
    { priceAmount: vehicle.priceAmount, priceCurrency: vehicle.priceCurrency }
  );

  let sentBackToReview = false;
  if (
    materialChange &&
    req.user.role !== 'admin' &&
    ['published', 'approved', 'expired'].includes(vehicle.status)
  ) {
    vehicle.status = 'pending';
    vehicle.publishedAt = null;
    vehicle.expiresAt = null;
    vehicle.promotedUntil = null;
    vehicle.promotedAt = null;
    sentBackToReview = true;
  }

  await vehicle.save();

  // A live listing got cheaper: tell the buyers who favourited it.
  // Not awaited; best-effort so it can never fail the seller's edit.
  if (vehicle.status === 'published') {
    notifyPriceDrop(vehicle, previousPrice);
  }

  res.json({ data: forOwner(vehicle), requiresReview: sentBackToReview });
});

// POST /api/vehicles/:id/renew  (owner or admin)
// Puts a live or expired listing back online for another lifetime.
// One conditional update, so two quick clicks renew only once.
const renewVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id).select('seller status renewalCount');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');
  lifecycle.assertCanRenew(vehicle, { maxRenewals: env.LISTING_MAX_RENEWALS });

  const now = new Date();
  const renewed = await Vehicle.findOneAndUpdate(
    {
      _id: vehicle._id,
      status: { $in: ['published', 'expired'] },
      renewalCount: { $lt: env.LISTING_MAX_RENEWALS },
    },
    {
      $set: {
        status: 'published',
        publishedAt: now,
        expiresAt: lifecycle.expiryFrom(now, env.LISTING_LIFETIME_DAYS),
        expiryReminderSentAt: null,
      },
      $inc: { renewalCount: 1 },
    },
    { new: true }
  );
  if (!renewed) throw ApiError.conflict('This listing can no longer be renewed').withCode('NOT_RENEWABLE');

  notify(renewed.seller, {
    type: 'listing.renewed',
    title: 'Your listing was renewed',
    body: `${renewed.year} ${renewed.make} ${renewed.model} is online until ${renewed.expiresAt.toISOString().slice(0, 10)}.`,
    link: '/seller/listings',
  }).catch(() => {});

  res.json({ data: forOwner(renewed) });
});

// POST /api/vehicles/:id/promote  (owner or admin)
// Starts a promotion. One conditional update starts it (so two clicks cannot
// start it twice); the per-seller limit is checked right after, and the
// promotion is undone if this one went over the limit.
const promoteVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id).select('seller status promotedUntil');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!isOwnerOrAdmin(vehicle, req)) throw ApiError.forbidden('Not your listing');
  const now = new Date();
  promo.assertCanPromote(vehicle, now);

  const until = promo.endsAt(now, env.PROMOTION_DAYS);
  const started = await Vehicle.findOneAndUpdate(
    { _id: vehicle._id, status: 'published', $or: [{ promotedUntil: null }, { promotedUntil: { $lte: now } }] },
    { $set: { promotedUntil: until, promotedAt: now } },
    { new: true }
  );
  if (!started) throw ApiError.conflict('This listing can no longer be promoted').withCode('ALREADY_PROMOTED');

  const active = await Vehicle.countDocuments({ seller: vehicle.seller, status: 'published', promotedUntil: { $gt: now } });
  if (active > env.PROMOTION_MAX_ACTIVE) {
    await Vehicle.updateOne({ _id: vehicle._id, promotedAt: now }, { $set: { promotedUntil: null, promotedAt: null } });
    throw ApiError.conflict(`You can promote at most ${env.PROMOTION_MAX_ACTIVE} listings at the same time`).withCode('PROMOTION_LIMIT');
  }
  res.json({ data: forOwner(started), promotion: { days: env.PROMOTION_DAYS, maxActive: env.PROMOTION_MAX_ACTIVE } });
});

// DELETE /api/vehicles/:id/promote  (owner or admin)
// Stops a promotion. When an administrator does it, it is audited and the seller is told.
const stopPromotion = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id).select('seller year make model');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!isOwnerOrAdmin(vehicle, req)) throw ApiError.forbidden('Not your listing');

  const r = await Vehicle.updateOne(
    { _id: vehicle._id, promotedUntil: { $ne: null } },
    { $set: { promotedUntil: null, promotedAt: null } }
  );
  const stopped = !!(r && r.modifiedCount);
  const byAdmin = req.user.role === 'admin' && String(vehicle.seller) !== String(req.userId);
  if (stopped && byAdmin) {
    await audit.record(req, { actor: req.userId, action: 'listing.unpromote', targetType: 'vehicle', targetId: vehicle._id, metadata: {} });
    notify(vehicle.seller, {
      type: 'listing.renewed',
      title: 'A promotion was switched off',
      body: `A moderator ended the promotion of your ${[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ')}.`,
      link: '/seller/listings',
    }).catch(() => {});
  }
  res.json({ ok: true, stopped });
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
  if (!(await team.canManage(vehicle, req))) {
    throw ApiError.forbidden('Not your listing');
  }

  if (vehicle.status !== 'draft' && vehicle.status !== 'rejected') {
    throw ApiError.badRequest('Listing cannot be submitted in its current state');
  }
  if (!vehicle.images || vehicle.images.length === 0) {
    throw ApiError.badRequest('Add at least one image before submitting');
  }

  // Give moderators an advisory risk score. Never blocks the submission.
  await assessAndStore(vehicle);

  vehicle.status = 'pending';
  await vehicle.save();
  res.json({ data: forOwner(vehicle) });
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
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');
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

  // Per-user storage limit (counts every photo on the owner's listings)
  try {
    const [row] = await Vehicle.aggregate([
      { $match: { seller: vehicle.seller } },
      { $unwind: '$images' },
      { $group: { _id: null, bytes: { $sum: '$images.sizeBytes' } } },
    ]);
    quota.assertWithinQuota({
      usedBytes: row ? row.bytes : 0,
      incomingBytes: quota.sumSizes(processed),
      limitMb: env.MAX_USER_STORAGE_MB,
      role: req.user.role,
    });
  } catch (err) {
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
      vehicle.expiresAt = null;
      vehicle.promotedUntil = null;
      vehicle.promotedAt = null;
    }
    await vehicle.save();
  } catch (err) {
    await Promise.all(processed.map((p) => imageService.deleteVehicleImage(p.storageKey)));
    throw err;
  }

  res.status(201).json({ data: stripImages(vehicle.toObject().images), status: vehicle.status });
});

const deleteImage = asyncHandler(async (req, res) => {
  const { id, imageId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(imageId)) throw ApiError.badRequest('Invalid image id');

  const vehicle = await Vehicle.findById(id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');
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
  res.json({ data: stripImages(vehicle.toObject().images) });
});

/**
 * PUT /api/vehicles/:id/images/order   body: { order: [imageId, ...] }
 * The seller's chosen photo order; the first photo becomes the main one.
 * Re-ordering adds no new content, so a live listing stays live.
 */
const reorderImages = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(vehicle, req))) throw ApiError.forbidden('Not your listing');
  if (LOCKED_STATUSES.includes(vehicle.status)) {
    throw ApiError.badRequest('This listing can no longer be edited');
  }

  const current = vehicle.images.map((img) => (typeof img.toObject === 'function' ? img.toObject() : img));
  vehicle.images = orderPhotos(current, req.body.order);
  await vehicle.save();

  res.json({ data: stripImages(vehicle.toObject().images) });
});

// ---------- favourites ---------------------------------------
const toggleFavorite = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const vehicle = await Vehicle.findOne({ _id: id, status: 'published' }).select('_id priceAmount priceCurrency');
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  const existing = await Favorite.findOneAndDelete({ user: req.userId, vehicle: id });
  if (existing) {
    await Vehicle.updateOne({ _id: id }, { $inc: { 'stats.favorites': -1 } });
    return res.json({ favorited: false });
  }

  try {
    await Favorite.create({
      user: req.userId,
      vehicle: id,
      savedAmount: Number(vehicle.priceAmount) || 0,
      savedCurrency: vehicle.priceCurrency === 'USD' ? 'USD' : 'KES',
    });
    await Vehicle.updateOne({ _id: id }, { $inc: { 'stats.favorites': 1 } });
  } catch (err) {
    // Two quick taps can race; the unique index makes the second one a no-op.
    if (err && err.code !== 11000) throw err;
  }
  res.json({ favorited: true });
});

module.exports = {
  listMyVehicles,
  getMyVehicle,
  listVehicles,
  compareVehicles,
  getSimilarVehicles,
  getVehicleById,
  getPriceHistory,
  getMarketInsight,
  setSaleStatus,
  renewVehicle,
  promoteVehicle,
  stopPromotion,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  submitForReview,
  uploadImages,
  deleteImage,
  reorderImages,
  toggleFavorite,
  // exported for tests and other controllers
  _internal: {
    pickWritable, buildPublicFilter, toPublic, forOwner, stripImages, parseCompareIds, buildHighlights,
    similarityScore,
  },
};

// =============================================================
// END OF FILE: backend/src/controllers/vehicleController.js
// PROJECT: Rotavo Motors
// =============================================================