// =============================================================
// FILE: backend/src/controllers/paymentController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   HTTP layer for paid promotions. Thin: the rules live in
//   services/paymentService.js and services/paymentRules.js.
//
//     GET  /api/payments/config                 price, days, limit, whether paying is available
//     POST /api/payments/promotions/:vehicleId  { phone } start an M-Pesa payment
//     GET  /api/payments/mine                   my payment history (with the car and a reference)
//     GET  /api/payments/:id                    one of my payments; while it is pending this
//                                               also asks the provider (so a lost callback
//                                               does not leave the seller waiting)
//     POST /api/payments/webhook/:provider/:paymentId/:token
//                                               the provider's result (no login, no CSRF;
//                                               the secret token in the URL is the proof)
//
//   A seller only ever sees their own payments, and never the provider
//   reference or the full phone number.
// =============================================================

'use strict';

const env = require('../config/env');
const Payment = require('../models/Payment');
const Vehicle = require('../models/Vehicle');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/auditService');
const { notify } = require('../services/notificationService');
const { getProvider } = require('../services/paymentProviders');
const service = require('../services/paymentService');
const User = require('../models/User');
const emailService = require('../services/emailService');
const { makeReceiptSender } = require('../services/paymentReceipt');

function cfg() {
  return {
    priceKes: env.PROMOTION_PRICE_KES,
    days: env.PROMOTION_DAYS,
    maxActive: env.PROMOTION_MAX_ACTIVE,
    pendingMinutes: env.PAYMENT_PENDING_MINUTES,
    secret: env.PAYMENT_WEBHOOK_SECRET,
    callbackBase: env.PAYMENT_CALLBACK_BASE_URL,
  };
}

const receiptSender = makeReceiptSender({ User, buttonEmail: emailService.buttonEmail, appUrl: env.APP_URL });

function deps() {
  return { Payment, Vehicle, provider: getProvider(), notify, audit, sendReceipt: receiptSender, cfg: cfg() };
}

// GET /api/payments/config
const getConfig = asyncHandler(async (req, res) => {
  const c = cfg();
  res.json({
    data: {
      priceKes: c.priceKes,
      days: c.days,
      maxActive: c.maxActive,
      enabled: c.priceKes > 0 && !!getProvider(),
      required: c.priceKes > 0 && req.user.role !== 'admin',
    },
  });
});

// POST /api/payments/promotions/:vehicleId
const startPromotion = asyncHandler(async (req, res) => {
  const out = await service.startPromotionPayment({
    ...deps(),
    userId: req.userId,
    vehicleId: req.params.vehicleId,
    phone: req.body && req.body.phone,
  });
  res.status(201).json({ data: out.payment, message: out.message });
});

// GET /api/payments/mine
const listMine = asyncHandler(async (req, res) => {
  const rows = await Payment.find({ user: req.userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('vehicle', 'year make model')
    .lean();
  res.json({ data: rows.map(service.toSeller) });
});

// GET /api/payments/:id
const getOne = asyncHandler(async (req, res) => {
  let payment = await Payment.findOne({ _id: req.params.id, user: req.userId });
  if (!payment) throw ApiError.notFound('Payment not found');
  payment = await service.refreshPayment({ ...deps(), payment });
  res.json({ data: service.toClient(payment) });
});

// POST /api/payments/webhook/:provider/:paymentId/:token
const webhook = asyncHandler(async (req, res) => {
  const out = await service.handleCallback({
    ...deps(),
    paymentId: req.params.paymentId,
    token: req.params.token,
    body: req.body,
  });
  // The shape Safaricom expects. Same answer whatever was decided, so nothing leaks.
  res.status(200).json({ ResultCode: 0, ResultDesc: out.accepted ? 'Accepted' : 'Ignored' });
});

module.exports = { getConfig, startPromotion, listMine, getOne, webhook, _internal: { cfg } };

// =============================================================
// END OF FILE: backend/src/controllers/paymentController.js
// PROJECT: Rotavo Motors
// =============================================================