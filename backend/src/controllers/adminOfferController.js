// =============================================================
// FILE: backend/src/controllers/adminOfferController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Administrator tools for price offers.
//     GET  /api/admin/offers?status=&attention=true&page=&limit=   the queue
//     GET  /api/admin/offers/:id                                    one offer with its history
//     POST /api/admin/offers/:id/cancel   { reason }                end a stuck or disputed offer
//   Rules live in services/offerAdminRules.js. Cancelling is ONE
//   conditional update (the offer must still be in the status the admin
//   saw), so it cannot clash with a buyer or seller acting at the same
//   moment. An accepted deal also releases the car's reservation. Both
//   people are notified with the reason and the action is audited.
//   Emails and phone numbers are never shown here: only display names.
// =============================================================

'use strict';

const Offer = require('../models/Offer');
const Vehicle = require('../models/Vehicle');
const rules = require('../services/offerRules');
const adminRules = require('../services/offerAdminRules');
const sale = require('../services/saleStatusService');
const audit = require('../services/auditService');
const { notify } = require('../services/notificationService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

const VEHICLE_FIELDS = 'make model year status priceAmount priceCurrency';

function label(v) {
  return [v && v.year, v && v.make, v && v.model].filter(Boolean).join(' ') || 'a listing';
}

function shapeForAdmin(o, now = new Date()) {
  const vehicle = o.vehicle && o.vehicle._id ? o.vehicle : null;
  return {
    _id: o._id,
    status: o.status,
    amount: o.amount,
    counterAmount: o.counterAmount,
    agreedAmount: rules.agreedAmount(o),
    currency: o.currency,
    listPrice: o.listPrice,
    message: o.message,
    counterMessage: o.counterMessage,
    expiresAt: o.expiresAt,
    respondedAt: o.respondedAt,
    createdAt: o.createdAt,
    history: Array.isArray(o.history) ? o.history : [],
    vehicle: vehicle
      ? { _id: vehicle._id, label: label(vehicle), status: vehicle.status }
      : { _id: o.vehicle, label: 'a listing', status: null },
    buyer: o.buyer && o.buyer.name ? { _id: o.buyer._id, name: o.buyer.name } : { _id: o.buyer },
    seller: o.seller && o.seller.name ? { _id: o.seller._id, name: o.seller.name } : { _id: o.seller },
    attention: adminRules.attentionFlags(o, vehicle, now),
  };
}

const listOffers = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const now = new Date();
  const filter = {};
  if (typeof req.query.status === 'string' && rules.STATUSES.includes(req.query.status)) {
    filter.status = req.query.status;
  }
  // "Needs attention" = accepted deals that never completed.
  if (req.query.attention === 'true') {
    filter.status = 'accepted';
    filter.respondedAt = { $lte: adminRules.staleCutoff(now) };
  }
  const [items, total] = await Promise.all([
    Offer.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit)
      .populate('vehicle', VEHICLE_FIELDS).populate('buyer', 'name').populate('seller', 'name').lean(),
    Offer.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map((o) => shapeForAdmin(o, now)), total, p));
});

const getOffer = asyncHandler(async (req, res) => {
  const o = await Offer.findById(req.params.id)
    .populate('vehicle', VEHICLE_FIELDS).populate('buyer', 'name').populate('seller', 'name').lean();
  if (!o) throw ApiError.notFound('Offer not found');
  res.json({ data: shapeForAdmin(o) });
});

// POST /api/admin/offers/:id/cancel   { reason }
const cancelOffer = asyncHandler(async (req, res) => {
  const reason = adminRules.cleanReason(req.body && req.body.reason);
  const offer = await Offer.findById(req.params.id).lean();
  if (!offer) throw ApiError.notFound('Offer not found');
  const next = adminRules.cancelStatus(offer.status);

  const now = new Date();
  const updated = await Offer.findOneAndUpdate(
    { _id: offer._id, status: offer.status },
    {
      $set: { status: next, open: false, respondedAt: now },
      $push: { history: { by: 'admin', action: 'admin_cancel', note: reason, at: now } },
    },
    { new: true }
  );
  if (!updated) throw ApiError.conflict('This offer changed. Refresh and try again.').withCode('INVALID_TRANSITION');

  // A cancelled deal gives the car back to the market (only if it is still just reserved).
  let released = false;
  if (offer.status === 'accepted') {
    const r = await Vehicle.updateOne({ _id: offer.vehicle, status: 'reserved' }, { $set: sale.fieldsFor('unreserve', now) });
    released = !!(r && r.modifiedCount);
  }

  const vehicle = await Vehicle.findById(offer.vehicle).select(VEHICLE_FIELDS).lean();
  await audit.record(req, {
    actor: req.userId,
    action: 'offer.admin_cancel',
    targetType: 'offer',
    targetId: offer._id,
    metadata: { from: offer.status, reason, releasedReservation: released },
  });

  const text = `A Rotavo moderator closed the offer on the ${label(vehicle)}. Reason: ${reason}`;
  notify(offer.buyer, { type: 'offer.update', title: 'An offer was closed by a moderator', body: text, link: '/offers' });
  notify(offer.seller, { type: 'offer.update', title: 'An offer was closed by a moderator', body: text, link: '/seller/offers' });

  const full = await Offer.findById(offer._id)
    .populate('vehicle', VEHICLE_FIELDS).populate('buyer', 'name').populate('seller', 'name').lean();
  res.json({ data: shapeForAdmin(full, now), releasedReservation: released });
});

module.exports = { listOffers, getOffer, cancelOffer, shapeForAdmin };

// =============================================================
// END OF FILE: backend/src/controllers/adminOfferController.js
// PROJECT: Rotavo Motors
// =============================================================
