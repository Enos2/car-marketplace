// =============================================================
// FILE: backend/src/controllers/adminRevenueController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/admin/revenue?days=30   promotion revenue report for
//   administrators: money received, refunded, net, number of payments,
//   average payment, money still owed back, and a per-day series.
//   Only paid payments are counted; the report holds no names, phone
//   numbers or other personal data. The maths is in
//   services/revenueRules.js. Reading is limited to 5000 payments in the
//   window (a safety cap), and the answer says if the cap was reached.
// =============================================================

'use strict';

const Payment = require('../models/Payment');
const asyncHandler = require('../utils/asyncHandler');
const { buildRevenue, clampDays } = require('../services/revenueRules');

const CAP = 5000;
const DAY = 86400000;

const getRevenue = asyncHandler(async (req, res) => {
  const days = clampDays(req.query.days === undefined ? 30 : req.query.days);
  const now = new Date();
  // One extra day so the earliest Kenyan day is complete whatever the clock says.
  const since = new Date(now.getTime() - (days + 1) * DAY);
  const rows = await Payment.find({ status: 'paid', paidAt: { $gte: since } })
    .select('amountMinor paidAt refundedAt activation')
    .sort({ paidAt: -1 })
    .limit(CAP)
    .lean();
  res.json({ data: { ...buildRevenue({ rows, now, days }), truncated: rows.length >= CAP }, currency: 'KES' });
});

module.exports = { getRevenue };

// =============================================================
// END OF FILE: backend/src/controllers/adminRevenueController.js
// PROJECT: Rotavo Motors
// =============================================================
