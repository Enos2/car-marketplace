// =============================================================
// FILE: backend/src/controllers/offerController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Price offers on listings.
//     POST /api/vehicles/:vehicleId/offers   buyer makes an offer
//     GET  /api/offers/mine                  offers I made
//     GET  /api/offers/received              offers on my listings
//     GET  /api/offers/for-vehicle/:vehicleId my latest offer on one car
//     POST /api/offers/:id/respond           accept, decline, counter, withdraw
//   Rules live in services/offerRules.js. Every change is ONE conditional
//   update (offer still open and not expired), so a double click or a
//   race between buyer and seller cannot apply twice. Accepting reserves
//   the listing (also conditional) and declines the car's other open
//   offers. Offers are only visible to the buyer and the seller; emails
//   and phone numbers are never included, and neither are the photo
//   fingerprints or storage keys of the car. Only verified emails can offer.
// =============================================================

'use strict';

const Offer = require('../models/Offer');
const Vehicle = require('../models/Vehicle');
const blocks = require('../services/blockService');
const rules = require('../services/offerRules');
const sale = require('../services/saleStatusService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { notify } = require('../services/notificationService');

const VEHICLE_FIELDS = 'make model year images priceAmount priceCurrency status';

function label(v) {
  return [v && v.year, v && v.make, v && v.model].filter(Boolean).join(' ') || 'your listing';
}

/** The car as shown inside an offer: photos without fingerprints and storage keys. */
function shapeVehicle(v) {
  if (!v || !v._id) return { _id: v };
  if (!Array.isArray(v.images)) return v;
  return {
    ...v,
    images: v.images.map((img) => {
      const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
      return rest;
    }),
  };
}

/** Plain shape for the client; the other side only shows a display name. */
function shape(o, role) {
  return {
    _id: o._id,
    role,
    status: o.status,
    amount: o.amount,
    currency: o.currency,
    listPrice: o.listPrice,
    message: o.message,
    counterAmount: o.counterAmount,
    counterMessage: o.counterMessage,
    agreedAmount: rules.agreedAmount(o),
    expiresAt: o.expiresAt,
    respondedAt: o.respondedAt,
    createdAt: o.createdAt,
    vehicle: shapeVehicle(o.vehicle),
    buyer: role === 'seller' && o.buyer && o.buyer.name ? { _id: o.buyer._id, name: o.buyer.name } : undefined,
    seller: role === 'buyer' && o.seller && o.seller.name ? { _id: o.seller._id, name: o.seller.name } : undefined,
  };
}

// POST /api/vehicles/:vehicleId/offers   { amount (minor units), message? }
const createOffer = asyncHandler(async (req, res) => {
  if (!req.user || !req.user.emailVerifiedAt) {
    throw ApiError.forbidden('Verify your email address before making an offer').withCode('EMAIL_NOT_VERIFIED');
  }
  const vehicle = await Vehicle.findById(req.params.vehicleId)
    .select('seller status make model year priceAmount priceCurrency')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (vehicle.status !== 'published') throw ApiError.badRequest('This car is not open to offers').withCode('NOT_AVAILABLE');
  if (String(vehicle.seller) === String(req.userId)) throw ApiError.badRequest('You cannot make an offer on your own listing');
  await blocks.assertNotBlocked(req.userId, vehicle.seller);

  const clean = rules.cleanNewOffer(req.body, vehicle.priceAmount);
  const now = new Date();
  let offer;
  try {
    offer = await Offer.create({
      vehicle: vehicle._id,
      seller: vehicle.seller,
      buyer: req.userId,
      amount: clean.amount,
      currency: vehicle.priceCurrency || 'KES',
      listPrice: vehicle.priceAmount,
      message: clean.message,
      expiresAt: rules.expiryFrom(now),
      history: [{ by: 'buyer', action: 'offer', amount: clean.amount, at: now }],
    });
  } catch (err) {
    if (err && err.code === 11000) {
      throw ApiError.conflict('You already have an open offer on this car').withCode('OFFER_EXISTS');
    }
    throw err;
  }

  notify(vehicle.seller, {
    type: 'offer.new',
    title: 'New offer on your car',
    body: `${rules.formatMoney(clean.amount, offer.currency)} offered for your ${label(vehicle)}`,
    link: '/seller/offers',
  });
  res.status(201).json({ data: shape(offer.toObject(), 'buyer') });
});

async function list(req, res, filter, role) {
  const p = parsePagination(req.query);
  if (req.query.status && rules.STATUSES.includes(req.query.status)) {
    filter.status = req.query.status;
  }
  const populate = role === 'seller' ? { path: 'buyer', select: 'name' } : { path: 'seller', select: 'name' };
  const [items, total] = await Promise.all([
    Offer.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit)
      .populate('vehicle', VEHICLE_FIELDS).populate(populate).lean(),
    Offer.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map((o) => shape(o, role)), total, p));
}

const listMine = asyncHandler((req, res) => list(req, res, { buyer: req.userId }, 'buyer'));
const listReceived = asyncHandler((req, res) => list(req, res, { seller: req.userId }, 'seller'));

const forVehicle = asyncHandler(async (req, res) => {
  const o = await Offer.findOne({ vehicle: req.params.vehicleId, buyer: req.userId })
    .sort({ createdAt: -1 }).populate('seller', 'name').lean();
  res.json({ data: o ? shape({ ...o, vehicle: { _id: o.vehicle } }, 'buyer') : null });
});

// POST /api/offers/:id/respond   { action, amount?, message? }
const respond = asyncHandler(async (req, res) => {
  const offer = await Offer.findById(req.params.id).lean();
  const role = offer && rules.roleOf(offer, req.userId);
  if (!offer || !role) throw ApiError.notFound('Offer not found');

  const now = new Date();
  if (rules.isExpired(offer, now)) {
    await Offer.updateOne(
      { _id: offer._id, open: true },
      { $set: { status: 'expired', open: false, respondedAt: now }, $push: { history: { by: 'system', action: 'expire', at: now } } }
    );
    throw ApiError.conflict('This offer has expired').withCode('OFFER_EXPIRED');
  }

  const action = req.body.action;
  const next = rules.nextStatus(offer.status, role, action);
  const vehicle = await Vehicle.findById(offer.vehicle).select('status make model year priceAmount').lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  const set = { status: next, open: rules.OPEN_STATUSES.includes(next), respondedAt: now };
  let amountForHistory;
  if (action === 'counter') {
    const c = rules.cleanCounter(req.body, offer.amount, offer.listPrice);
    set.counterAmount = c.amount;
    set.counterMessage = c.message;
    set.expiresAt = rules.expiryFrom(now);
    set.reminderSentAt = null; // the new clock gets its own "about to close" reminder
    amountForHistory = c.amount;
  }

  // Accepting needs the car to still be on sale: reserve it first (atomic).
  let reserved = false;
  if (next === 'accepted') {
    const r = await Vehicle.findOneAndUpdate(
      { _id: offer.vehicle, status: 'published' },
      { $set: sale.fieldsFor('reserved', now) },
      { new: true }
    );
    if (!r) throw ApiError.conflict('This car is no longer on sale').withCode('NOT_AVAILABLE');
    reserved = true;
    amountForHistory = offer.counterAmount || offer.amount;
  }

  const updated = await Offer.findOneAndUpdate(
    { _id: offer._id, status: offer.status, open: true, expiresAt: { $gt: now } },
    { $set: set, $push: { history: { by: role, action, amount: amountForHistory, at: now } } },
    { new: true }
  );
  if (!updated) {
    if (reserved) {
      await Vehicle.updateOne({ _id: offer.vehicle, status: 'reserved' }, { $set: sale.fieldsFor('unreserve', now) });
    }
    throw ApiError.conflict('This offer changed. Refresh and try again.').withCode('INVALID_TRANSITION');
  }

  if (next === 'accepted') await declineOthers(updated, vehicle, now);
  notifyOtherSide(updated, role, action, vehicle);
  res.json({ data: shape(updated.toObject(), role) });
});

/** After an accept, the car's other open offers are closed and their buyers told. */
async function declineOthers(accepted, vehicle, now) {
  const others = await Offer.find({ vehicle: accepted.vehicle, open: true, _id: { $ne: accepted._id } })
    .select('_id buyer').limit(200).lean();
  for (const o of others) {
    const r = await Offer.updateOne(
      { _id: o._id, open: true },
      { $set: { status: 'declined', open: false, respondedAt: now }, $push: { history: { by: 'system', action: 'decline', at: now } } }
    );
    if (r && r.modifiedCount) {
      notify(o.buyer, {
        type: 'offer.update',
        title: 'Your offer was not accepted',
        body: `The ${label(vehicle)} is now reserved for another buyer.`,
        link: '/offers',
      });
    }
  }
}

function notifyOtherSide(offer, role, action, vehicle) {
  const car = label(vehicle);
  const money = (n) => rules.formatMoney(n, offer.currency);
  if (role === 'seller') {
    const texts = {
      accept: ['Your offer was accepted', `Accepted at ${money(offer.amount)} for the ${car}. Message the seller to arrange the next step.`],
      decline: ['Your offer was declined', `The seller declined your offer on the ${car}.`],
      counter: ['The seller made a counter offer', `${money(offer.counterAmount)} for the ${car}. Reply within 72 hours.`],
    };
    const t = texts[action];
    if (t) notify(offer.buyer, { type: 'offer.update', title: t[0], body: t[1], link: '/offers' });
    return;
  }
  const texts = {
    accept: ['Your counter offer was accepted', `Agreed at ${money(rules.agreedAmount(offer))} for your ${car}. The listing is now reserved.`],
    withdraw: ['An offer was withdrawn', `The buyer withdrew the offer on your ${car}.`],
  };
  const t = texts[action];
  if (t) notify(offer.seller, { type: 'offer.update', title: t[0], body: t[1], link: '/seller/offers' });
}

module.exports = { createOffer, listMine, listReceived, forVehicle, respond, shape };

// =============================================================
// END OF FILE: backend/src/controllers/offerController.js
// PROJECT: Rotavo Motors
// =============================================================