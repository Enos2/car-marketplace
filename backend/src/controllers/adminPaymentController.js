// =============================================================
// FILE: backend/src/controllers/adminPaymentController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Administrator view of promotion payments.
//     GET   /api/admin/payments?attention=true&page=&limit=
//           all payments, newest first; attention=true shows only the ones
//           that need a person: money taken but the promotion did not start,
//           or an amount that did not match.
//     PATCH /api/admin/payments/:id/refunded   { note }
//           records that the refund was done (outside Rotavo Motors, in the
//           M-Pesa portal). Audited. Rotavo Motors never moves money by itself.
//   Names only; no emails, no phone numbers (a masked number is shown).
// =============================================================

'use strict';

const Payment = require('../models/Payment');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const audit = require('../services/auditService');
const rules = require('../services/paymentRules');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

const ATTENTION_FILTER = {
  refundedAt: null,
  $or: [{ status: 'review' }, { status: 'paid', activation: 'not_applied' }],
};

function shape(p) {
  return {
    _id: p._id,
    status: p.status,
    amountKes: rules.toShillings(p.amountMinor),
    phoneMasked: p.phoneMasked || '',
    receipt: p.receipt || '',
    activation: p.activation || null,
    failureReason: p.failureReason || '',
    createdAt: p.createdAt,
    paidAt: p.paidAt || null,
    refundedAt: p.refundedAt || null,
    refundNote: p.refundNote || '',
    needsAttention: rules.needsAttention(p),
    seller: p.user && p.user.name ? { _id: p.user._id, name: p.user.name } : { _id: p.user },
    vehicle: p.vehicle && p.vehicle.make
      ? { _id: p.vehicle._id, label: [p.vehicle.year, p.vehicle.make, p.vehicle.model].filter(Boolean).join(' ') }
      : { _id: p.vehicle },
  };
}

const listPayments = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = req.query.attention === 'true' ? ATTENTION_FILTER : {};
  const [items, total, attention] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit)
      .populate('user', 'name').populate('vehicle', 'year make model').lean(),
    Payment.countDocuments(filter),
    Payment.countDocuments(ATTENTION_FILTER),
  ]);
  res.json({ ...paginatedResponse(items.map(shape), total, p), attention });
});

const markRefunded = asyncHandler(async (req, res) => {
  const note = String((req.body && req.body.note) || '').trim().slice(0, 300);
  const r = await Payment.findOneAndUpdate(
    { _id: req.params.id, refundedAt: null, $or: [{ status: 'review' }, { status: 'paid', activation: 'not_applied' }] },
    { $set: { refundedAt: new Date(), refundNote: note } },
    { new: true }
  );
  if (!r) throw ApiError.conflict('This payment does not need a refund, or it was already marked').withCode('NOT_REFUNDABLE');
  await audit.record(req, { actor: req.userId, action: 'payment.refunded', targetType: 'payment', targetId: r._id, metadata: { note } });
  res.json({ ok: true });
});

module.exports = { listPayments, markRefunded, _internal: { shape, ATTENTION_FILTER } };

// =============================================================
// END OF FILE: backend/src/controllers/adminPaymentController.js
// =============================================================
