// =============================================================
// FILE: backend/src/services/viewingService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Business logic for vehicle viewings at Rotavo Motors:
//   reference generation, slot availability, and booking creation.
//
// Design rules:
//   - Every status and price is computed server-side. A status is
//     never taken from the client.
//   - A slot is free only when it does not OVERLAP any active
//     booking of that seller (not just "same start time").
//   - Double booking is blocked by the database itself: every
//     booking reserves 5-minute slot keys carrying a unique index
//     (see models/Viewing.js and utils/slots.js). If two buyers
//     submit the same slot at the same instant, exactly one insert
//     succeeds and the other receives a 409 "Slot is already booked".
//   - Times are interpreted in the marketplace time zone
//     (VIEWING_TZ_OFFSET_MINUTES, Kenya = UTC+3). Bookings need at
//     least VIEWING_MIN_LEAD_MINUTES notice and cannot be more than
//     VIEWING_MAX_DAYS_AHEAD days away.
//   - Paid viewings are switched off (env.PAID_VIEWINGS_ENABLED is
//     false) until payment, signed webhooks and refunds are built.
//     A seller cannot set a fee, and a booking never reaches a
//     "pending-payment" state.
// =============================================================

'use strict';

const crypto = require('crypto');
const Viewing = require('../models/Viewing');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const slots = require('../utils/slots');
const { notify } = require('./notificationService');

const MAX_ACTIVE_BOOKINGS_PER_BUYER = 10;

// ---------- reference generation -----------------------------
// Format: VM-YYYYMMDD-XXXXXX (6 random base32 chars)
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1

function randomRefSuffix(len = 6) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
  }
  return out;
}

function datePart(d = new Date()) {
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

async function generateUniqueReference() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const ref = `VM-${datePart()}-${randomRefSuffix(6)}`;
    const exists = await Viewing.exists({ reference: ref });
    if (!exists) return ref;
  }
  throw ApiError.internal('Could not generate unique booking reference');
}

// ---------- time helpers -------------------------------------
/** UTC instant of "date + HH:mm" in the marketplace time zone. */
function slotStartInstant(dateISO, hhmm) {
  const [y, m, d] = dateISO.split('-').map((x) => parseInt(x, 10));
  const minutes = slots.timeToMinutes(hhmm);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes) - env.VIEWING_TZ_OFFSET_MINUTES * 60_000);
}

function parseDate(dateISO) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateISO))) {
    throw ApiError.badRequest('Invalid date');
  }
  const date = new Date(`${dateISO}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateISO) {
    throw ApiError.badRequest('Invalid date');
  }
  return date;
}

/** True when this start time is far enough ahead and not too far away. */
function isBookableInstant(startInstant, now = new Date()) {
  const lead = startInstant.getTime() - now.getTime();
  if (lead < env.VIEWING_MIN_LEAD_MINUTES * 60_000) return false;
  if (lead > env.VIEWING_MAX_DAYS_AHEAD * 86_400_000) return false;
  return true;
}

// ---------- slot availability --------------------------------
/** Active bookings of a seller on a date (start/end only). */
async function getBookedSlots(sellerId, dateISO) {
  return Viewing.find({
    seller: sellerId,
    date: dateISO,
    bookingStatus: { $nin: slots.INACTIVE_BOOKING_STATUSES },
  })
    .select('startTime endTime')
    .lean();
}

function weekdayAllowed(availability, date) {
  return Array.isArray(availability.days) && availability.days.includes(date.getUTCDay());
}

async function listAvailableSlots(vehicleId, dateISO) {
  const date = parseDate(dateISO);

  const vehicle = await Vehicle.findOne({ _id: vehicleId, status: 'published' })
    .select('seller')
    .lean();
  if (!vehicle || !vehicle.seller) throw ApiError.notFound('Vehicle not found');

  const seller = await User.findOne({ _id: vehicle.seller, status: 'active' })
    .select('viewingAvailability')
    .lean();
  if (!seller) throw ApiError.notFound('Seller not found for vehicle');

  const availability = seller.viewingAvailability || null;
  if (!availability || !availability.days || !availability.windows) {
    return { vehicle: vehicle._id, date: dateISO, slots: [], reason: 'seller-has-no-availability' };
  }
  if (!weekdayAllowed(availability, date)) {
    return { vehicle: vehicle._id, date: dateISO, slots: [], reason: 'not-a-working-day' };
  }
  if (availability.feeMinor > 0 && !env.PAID_VIEWINGS_ENABLED) {
    return { vehicle: vehicle._id, date: dateISO, slots: [], reason: 'paid-viewings-unavailable' };
  }

  const booked = await getBookedSlots(vehicle.seller, dateISO);
  const now = new Date();

  const free = slots
    .generateSlotStarts(availability)
    .filter((s) => isBookableInstant(slotStartInstant(dateISO, s.start), now))
    .filter((s) => !booked.some((b) => slots.intervalsOverlap(s.start, s.end, b.startTime, b.endTime)))
    .map((s) => ({
      start: s.start,
      end: s.end,
      durationMinutes: availability.slotMinutes,
      location: availability.location || '',
    }));

  return {
    vehicle: vehicle._id,
    date: dateISO,
    slotMinutes: availability.slotMinutes,
    slots: free,
  };
}

// ---------- booking creation ---------------------------------
/**
 * Create a viewing booking.
 * @param {object} params
 * @param {object} params.buyerUser  - the signed-in user (required)
 * @param {string} params.vehicleId
 * @param {object} params.input      - validated payload
 */
async function createBooking({ buyerUser, vehicleId, input }) {
  const date = parseDate(input.date);

  const vehicle = await Vehicle.findOne({ _id: vehicleId, status: 'published' })
    .select('seller make model year')
    .lean();
  if (!vehicle || !vehicle.seller) throw ApiError.notFound('Vehicle not found');

  if (String(vehicle.seller) === String(buyerUser._id)) {
    throw ApiError.badRequest('You cannot book a viewing of your own vehicle');
  }

  const seller = await User.findOne({ _id: vehicle.seller, status: 'active' })
    .select('name viewingAvailability')
    .lean();
  if (!seller) throw ApiError.notFound('Seller not found');

  const availability = seller.viewingAvailability || null;
  if (!availability || !availability.windows) {
    throw ApiError.badRequest('Seller has not published viewing availability');
  }
  if (!weekdayAllowed(availability, date)) {
    throw ApiError.badRequest('Selected date is not a working day');
  }

  const requested = slots
    .generateSlotStarts(availability)
    .find((s) => s.start === input.startTime);
  if (!requested) throw ApiError.badRequest('Selected time is not a valid slot');

  if (!isBookableInstant(slotStartInstant(input.date, requested.start))) {
    throw ApiError.badRequest(
      `Viewings must be booked at least ${env.VIEWING_MIN_LEAD_MINUTES} minutes ahead and within ${env.VIEWING_MAX_DAYS_AHEAD} days`
    );
  }

  // Friendly pre-checks. The unique slot keys below are what actually
  // guarantee correctness; these just give clearer messages.
  const [mine, activeCount, overlapping] = await Promise.all([
    Viewing.exists({
      buyer: buyerUser._id,
      vehicle: vehicle._id,
      date: { $gte: new Date().toISOString().slice(0, 10) },
      bookingStatus: { $nin: slots.INACTIVE_BOOKING_STATUSES },
    }),
    Viewing.countDocuments({
      buyer: buyerUser._id,
      date: { $gte: new Date().toISOString().slice(0, 10) },
      bookingStatus: { $nin: slots.INACTIVE_BOOKING_STATUSES },
    }),
    getBookedSlots(vehicle.seller, input.date),
  ]);
  if (mine) throw ApiError.conflict('You already have an upcoming viewing booked for this vehicle');
  if (activeCount >= MAX_ACTIVE_BOOKINGS_PER_BUYER) {
    throw ApiError.badRequest('You have too many upcoming viewings. Cancel one before booking another.');
  }
  if (overlapping.some((b) => slots.intervalsOverlap(requested.start, requested.end, b.startTime, b.endTime))) {
    throw ApiError.conflict('Slot is already booked');
  }

  // -------- fee (server-authoritative) --------------------
  if (availability.feeMinor > 0 && !env.PAID_VIEWINGS_ENABLED) {
    throw ApiError.badRequest('Paid viewings are not available yet. Payment integration is pending.');
  }
  const viewingType = 'free';
  const feeMinor = 0;
  const feeCurrency = availability.feeCurrency || 'KES';

  // -------- create (retry only on a reference collision) ----
  let viewing = null;
  for (let attempt = 0; attempt < 3 && !viewing; attempt++) {
    const reference = await generateUniqueReference();
    try {
      viewing = await Viewing.create({
        reference,
        buyer: buyerUser._id,
        seller: vehicle.seller,
        vehicle: vehicle._id,
        buyerContact: {
          name: input.name || buyerUser.name,
          email: input.email || buyerUser.email,
          phone: input.phone || buyerUser.phone || '',
          preferredContact: input.preferredContact || 'any',
          note: input.note || '',
        },
        date: input.date,
        startTime: requested.start,
        endTime: requested.end,
        durationMinutes: availability.slotMinutes,
        location: availability.location || 'Location provided by seller',
        viewingType,
        feeMinor,
        feeCurrency,
        bookingStatus: 'confirmed',
        payment: {
          status: 'not-required',
          provider: '',
          transactionRef: '',
          amountMinor: 0,
          currency: feeCurrency,
        },
        receipt: {
          receiptId: crypto.randomUUID(),
          receiptNumber: `RCT-${reference}`,
          generatedAt: new Date(),
        },
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const pattern = err.keyPattern || {};
        if (pattern.slotKeys) throw ApiError.conflict('Slot is already booked');
        if (pattern.reference || pattern['receipt.receiptNumber']) continue; // try a new reference
        throw ApiError.conflict('Slot is already booked');
      }
      throw err;
    }
  }
  if (!viewing) throw ApiError.internal('Could not create the booking. Please try again.');

  logger.info('Viewing created', { reference: viewing.reference, viewingType });

  notify(vehicle.seller, {
    type: 'viewing.booked',
    title: 'New viewing booked',
    body: `${buyerUser.name} booked a viewing of the ${vehicle.year} ${vehicle.make} ${vehicle.model} on ${input.date} at ${requested.start}.`,
    link: '/seller/viewings',
  });

  return viewing;
}

module.exports = {
  generateUniqueReference,
  listAvailableSlots,
  createBooking,
  // exposed for tests
  _internal: { slotStartInstant, isBookableInstant, parseDate },
};

// =============================================================
// END OF FILE: backend/src/services/viewingService.js
// =============================================================
