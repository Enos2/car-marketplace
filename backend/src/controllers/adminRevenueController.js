// =============================================================
// FILE: backend/src/controllers/adminRevenueController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/admin/revenue?days=30   promotion revenue report for
//   administrators: money received, refunded, net, number of payments,
//   average payment, money still owed back, and a per-day series.
//   Only paid payments are counted; the report holds no names, phone
//   numbers or other personal data.
//   GET /api/admin/revenue.csv?days=30   the same report as a CSV download
//   (services/revenueCsv.js); each download is written to the audit log.
//   The maths is in
//   services/revenueRules.js. Reading is limited to 5000 payments in the
//   window (a safety cap), and the answer says if the cap was reached.
// =============================================================

'use strict';

const Payment = require('../models/Payment');
const asyncHandler = require('../utils/asyncHandler');
const { buildRevenue, clampDays } = require('../services/revenueRules');
const { buildRevenueCsv } = require('../services/revenueCsv');
const audit = require('../services/auditService');

const CAP = 5000;
const DAY = 86400000;

async function loadReport(query) {
  const days = clampDays(query.days === undefined ? 30 : query.days);
  const now = new Date();
  // One extra day so the earliest Kenyan day is complete whatever the clock says.
  const since = new Date(now.getTime() - (days + 1) * DAY);
  const rows = await Payment.find({ status: 'paid', paidAt: { $gte: since } })
    .select('amountMinor paidAt refundedAt activation')
    .sort({ paidAt: -1 })
    .limit(CAP)
    .lean();
  return { report: buildRevenue({ rows, now, days }), truncated: rows.length >= CAP, days, now };
}

const getRevenue = asyncHandler(async (req, res) => {
  const { report, truncated } = await loadReport(req.query);
  res.json({ data: { ...report, truncated }, currency: 'KES' });
});

const exportRevenueCsv = asyncHandler(async (req, res) => {
  const { report, days, now } = await loadReport(req.query);
  await audit.record(req, { actor: req.userId, action: 'admin.revenue.export', targetType: 'report', targetId: null, metadata: { days } });
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="rotavo-revenue-${now.toISOString().slice(0, 10)}-${days}d.csv"`,
    'Cache-Control': 'no-store',
  });
  res.send(buildRevenueCsv(report));
});

module.exports = { getRevenue, exportRevenueCsv };

// =============================================================
// END OF FILE: backend/src/controllers/adminRevenueController.js
// PROJECT: Rotavo Motors
// =============================================================
