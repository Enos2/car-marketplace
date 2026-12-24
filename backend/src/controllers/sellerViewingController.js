// =============================================================
// FILE: backend/src/controllers/sellerViewingController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Seller/dealer viewing availability and viewing management for
//   Rotavo Motors.
//
//   Sellers may only touch their OWN availability and bookings.
//   No cross-seller access.
//
//   Availability is validated: times must be real HH:mm values, each
//   window must end after it starts, windows must not overlap. A
//   viewing fee cannot be set while paid viewings are disabled.
//   The bookings a seller gets back never include the administrators'
//   internal note or internal slot keys (services/viewingView.js).
//   After the visit the seller records "completed" or "no-show"
//   (services/viewingOutcome.js); the change is one conditional update that also
//   stores when it happened, and a completed visit sends the buyer a thank-you
//   with the hint to rate (a reminder follows 3 days later, services/reviewInvites.js).
// =============================================================

'use strict';

const mongoose = require('mongoose');
const User = require('../models/User');
const Viewing = require('../models/Viewing');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const slots = require('../utils/slots');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const { notify } = require('../services/notificationService');
const { forParticipant } = require('../services/viewingView');
const { checkOutcome, completedMessage } = require('../services/viewingOutcome');

// -------- GET /api/sellers/me/availability
const getMyAvailability = asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId).select('viewingAvailability').lean();
  res.json({ data: user?.viewingAvailability || null });
});

// -------- PATCH /api/sellers/me/availability
const setMyAvailability = asyncHandler(async (req, res) => {
  const { days, windows, slotMinutes, location, feeMinor, feeCurrency } = req.body;

  if (!Array.isArray(days) || days.length === 0) {
    throw ApiError.badRequest('days must be a non-empty array');
  }
  const cleanDays = [...new Set(days.map((d) => Number(d)))].filter(
    (d) => Number.isInteger(d) && d >= 0 && d <= 6
  );
  if (cleanDays.length === 0) throw ApiError.badRequest('Pick at least one valid day');

  const check = slots.validateWindows(windows);
  if (!check.ok) throw ApiError.badRequest(check.error);

  const fee = Math.max(Number(feeMinor) || 0, 0);
  if (fee > 0 && !env.PAID_VIEWINGS_ENABLED) {
    throw ApiError.badRequest('Paid viewings are not available yet. Viewings are free for now.');
  }

  const availability = {
    days: cleanDays,
    windows: windows.map((w) => ({ start: String(w.start), end: String(w.end) })),
    slotMinutes: Math.min(Math.max(Math.round(Number(slotMinutes)) || 60, 15), 480),
    location: String(location || '').trim().slice(0, 300),
    feeMinor: 0,
    feeCurrency: feeCurrency === 'USD' ? 'USD' : 'KES',
  };

  await User.updateOne({ _id: req.userId }, { $set: { viewingAvailability: availability } });
  res.json({ data: availability });
});

// -------- GET /api/sellers/me/viewings
const listMyViewings = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = { seller: req.userId };
  const bookingStatus = Array.isArray(req.query.bookingStatus)
    ? req.query.bookingStatus[0]
    : req.query.bookingStatus;
  if (typeof bookingStatus === 'string' && bookingStatus) filter.bookingStatus = bookingStatus;

  const [items, total] = await Promise.all([
    Viewing.find(filter)
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('vehicle', 'make model year images')
      .populate('buyer', 'name email phone')
      .lean(),
    Viewing.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items.map((v) => forParticipant(v)), total, p));
});

// -------- POST /api/sellers/me/viewings/:id/cancel
const cancelAsSeller = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const viewing = await Viewing.findById(id);
  if (!viewing) throw ApiError.notFound('Viewing not found');
  if (String(viewing.seller) !== String(req.userId)) {
    throw ApiError.forbidden('Not your viewing');
  }
  if (!slots.isActiveBookingStatus(viewing.bookingStatus) || viewing.bookingStatus === 'completed') {
    throw ApiError.badRequest('Viewing cannot be cancelled in its current state');
  }

  viewing.bookingStatus = 'cancelled-by-seller';
  viewing.cancellation = {
    ...(viewing.cancellation || {}),
    cancelledAt: new Date(),
    cancelledBy: req.userId,
    cancelledByRole: 'seller',
    reason: String((req.body && req.body.reason) || '').slice(0, 500),
  };
  await viewing.save(); // also releases the time slot

  notify(viewing.buyer, {
    type: 'viewing.cancelled',
    title: 'Your viewing was cancelled',
    body: `The seller cancelled viewing ${viewing.reference} on ${viewing.date} at ${viewing.startTime}.`,
    link: '/viewings',
  });

  res.json({ data: { _id: viewing._id, bookingStatus: viewing.bookingStatus } });
});

// -------- POST /api/sellers/me/viewings/:id/outcome   { outcome: 'completed' | 'no-show' }
const recordOutcome = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const viewing = await Viewing.findById(id).select('seller buyer bookingStatus date startTime').lean();
  if (!viewing) throw ApiError.notFound('Viewing not found');
  if (String(viewing.seller) !== String(req.userId)) throw ApiError.forbidden('Not your viewing');

  const outcome = req.body && req.body.outcome;
  const check = checkOutcome(viewing, outcome, new Date(), env.VIEWING_TZ_OFFSET_MINUTES);
  if (!check.ok) {
    const err = check.code === 'BAD_OUTCOME' ? ApiError.badRequest(check.message) : ApiError.conflict(check.message);
    throw err.withCode(check.code);
  }

  // One conditional update: the viewing must still be in the status we checked.
  const r = await Viewing.updateOne(
    { _id: viewing._id, seller: req.userId, bookingStatus: viewing.bookingStatus },
    { $set: { bookingStatus: outcome, outcomeRecordedAt: new Date() } }
  );
  if (!r || !r.modifiedCount) {
    throw ApiError.conflict('This viewing changed. Refresh and try again.').withCode('NOT_RECORDABLE');
  }
  // A completed visit: thank the buyer and point to the rating. (A no-show tells nobody.)
  if (outcome === 'completed' && viewing.buyer) notify(viewing.buyer, completedMessage());
  res.json({ data: { _id: viewing._id, bookingStatus: outcome } });
});

module.exports = {
  getMyAvailability,
  setMyAvailability,
  listMyViewings,
  cancelAsSeller,
  recordOutcome,
};

// =============================================================
// END OF FILE: backend/src/controllers/sellerViewingController.js
// =============================================================