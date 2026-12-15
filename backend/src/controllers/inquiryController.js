// =============================================================
// FILE: backend/src/controllers/inquiryController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer → seller enquiry flow for Rotavo Motors (spec §8). When
//   a new enquiry is created the seller gets an in-app notification
//   and a best-effort email. Sellers cannot enquire on their own
//   listings. Seller inbox updates only accept known status values.
//   Privacy: what a seller gets back (inbox list and status updates) never
//   includes the anti-spam data (hashed IP address, browser name) or the
//   photo fingerprints of the car; see forSeller().
// =============================================================

'use strict';

const crypto = require('crypto');
const Inquiry = require('../models/Inquiry');
const blocks = require('../services/blockService');
const { applyLeadUpdate } = require('../services/leadService');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const emailService = require('../services/emailService');
const logger = require('../utils/logger');
const { notify } = require('../services/notificationService');

function hashIp(ip) {
  return crypto.createHash('sha256').update(String(ip || '')).digest('hex').slice(0, 32);
}

/** An enquiry as the seller may see it: no anti-spam data, no photo fingerprints. */
function forSeller(inquiry) {
  const o = inquiry && typeof inquiry.toObject === 'function' ? inquiry.toObject() : { ...inquiry };
  delete o.meta;
  if (o.vehicle && typeof o.vehicle === 'object' && Array.isArray(o.vehicle.images)) {
    o.vehicle = {
      ...o.vehicle,
      images: o.vehicle.images.map((img) => {
        const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
        return rest;
      }),
    };
  }
  return o;
}

const createInquiry = asyncHandler(async (req, res) => {
  const { vehicleId } = req.params;
  const { name, email, phone, preferredContact, message } = req.body;

  const vehicle = await Vehicle.findById(vehicleId)
    .select('seller status make model year')
    .lean();
  if (!vehicle) throw ApiError.notFound('Vehicle not found');
  if (vehicle.status !== 'published') throw ApiError.badRequest('Vehicle not available');
  if (req.userId && String(vehicle.seller) === String(req.userId)) {
    throw ApiError.badRequest('You cannot send an enquiry about your own listing');
  }

  if (req.userId) await blocks.assertNotBlocked(req.userId, vehicle.seller);

  const inquiry = await Inquiry.create({
    vehicle: vehicleId,
    seller: vehicle.seller,
    buyer: req.userId || null,
    name,
    email,
    phone: phone || '',
    preferredContact: preferredContact || 'any',
    message,
    meta: {
      ipHash: hashIp(req.ip),
      userAgent: (req.get('user-agent') || '').slice(0, 240),
    },
  });

  await Vehicle.updateOne({ _id: vehicleId }, { $inc: { 'stats.enquiries': 1 } });

  notify(vehicle.seller, {
    type: 'enquiry.new',
    title: 'New enquiry',
    body: `${name} asked about your ${vehicle.year || ''} ${vehicle.make || ''} ${vehicle.model || ''}`.replace(/\s+/g, ' ').trim(),
    link: '/seller/inquiries',
  });

  // Best-effort seller notification. Failure does not block the response.
  notifySeller(vehicle, inquiry).catch((err) => {
    logger.warn('Inquiry notification failed (non-fatal)', {
      inquiryId: String(inquiry._id),
      reason: err.message,
    });
  });

  res.status(201).json({ data: { _id: inquiry._id, status: inquiry.status } });
});

async function notifySeller(vehicle, inquiry) {
  const seller = await User.findById(vehicle.seller)
    .select('name email contactPreferences')
    .lean();
  if (!seller || !seller.email) return;
  if (seller.contactPreferences && seller.contactPreferences.emailNotifications === false) return;

  const vehicleLabel = `${vehicle.year || ''} ${vehicle.make || ''} ${vehicle.model || ''}`.trim();

  const text = [
    `New enquiry about your listing: ${vehicleLabel}`,
    '',
    `From:   ${inquiry.name}`,
    `Email:  ${inquiry.email}`,
    inquiry.phone ? `Phone:  ${inquiry.phone}` : null,
    `Prefers: ${inquiry.preferredContact || 'any'}`,
    '',
    'Message:',
    inquiry.message,
    '',
    `— Reply from your seller dashboard`,
  ]
    .filter(Boolean)
    .join('\n');

  await emailService.send({
    to: seller.email,
    subject: `New enquiry — ${vehicleLabel}`,
    text,
  });
}

// Seller inbox
const listMyInquiries = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = { seller: req.userId };
  if (req.query.status) filter.status = req.query.status;
  // ?followUp=due  ->  reminders whose date has passed and are still open
  if (req.query.followUp === 'due') {
    filter.followUpAt = { $lte: new Date() };
    filter.status = { $ne: 'closed' };
  }

  const [items, total] = await Promise.all([
    Inquiry.find(filter)
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('vehicle', 'make model year images')
      .lean(),
    Inquiry.countDocuments(filter),
  ]);

  res.json(paginatedResponse(items.map(forSeller), total, p));
});

const updateInquiry = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const inquiry = await Inquiry.findById(id);
  if (!inquiry) throw ApiError.notFound('Inquiry not found');
  if (String(inquiry.seller) !== String(req.userId) && req.user.role !== 'admin') {
    throw ApiError.forbidden('Not your inquiry');
  }

  try {
    applyLeadUpdate(inquiry, req.body);
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  await inquiry.save();
  res.json({ data: forSeller(inquiry) });
});

module.exports = { createInquiry, listMyInquiries, updateInquiry, _internal: { forSeller } };

// =============================================================
// END OF FILE: backend/src/controllers/inquiryController.js
// PROJECT: Rotavo Motors
// =============================================================