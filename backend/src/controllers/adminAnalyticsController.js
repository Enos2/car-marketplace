// =============================================================
// FILE: backend/src/controllers/adminAnalyticsController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/admin/analytics?days=30   (administrators only)
//   Marketplace health for the last 7 to 90 days (UTC days):
//     - daily new users, new listings, published listings, enquiries
//     - listings by status, top makes among live listings
//     - how fast sellers answer enquiries and how long moderation takes
//     - how old the oldest waiting listing is
//   Read-only; every query is bounded.
// =============================================================

'use strict';

const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Inquiry = require('../models/Inquiry');
const asyncHandler = require('../utils/asyncHandler');
const a = require('../services/analyticsService');
const { responseStats } = require('../services/leadService');

function perDay(Model, field, since, extra = {}) {
  return Model.aggregate([
    { $match: { [field]: { $gte: since }, ...extra } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: 'UTC' } }, n: { $sum: 1 } } },
  ]);
}

const analytics = asyncHandler(async (req, res) => {
  const days = a.parseDays(req.query.days);
  const now = new Date();
  const keys = a.dayKeys(days, now);
  const since = new Date(`${keys[0]}T00:00:00.000Z`);

  const [users, listings, published, enquiries, byStatus, topMakes, recentLeads, approvals, oldest, pendingCount] = await Promise.all([
    perDay(User, 'createdAt', since),
    perDay(Vehicle, 'createdAt', since),
    perDay(Vehicle, 'publishedAt', since),
    perDay(Inquiry, 'createdAt', since),
    Vehicle.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Vehicle.aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: '$make', n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]),
    Inquiry.find({ createdAt: { $gte: since } }).select('createdAt firstRespondedAt').limit(5000).lean(),
    Vehicle.find({ publishedAt: { $gte: since } }).select('createdAt publishedAt').limit(2000).lean(),
    Vehicle.findOne({ status: 'pending' }).sort({ updatedAt: 1 }).select('updatedAt').lean(),
    Vehicle.countDocuments({ status: 'pending' }),
  ]);

  const leadStats = responseStats(recentLeads);
  const approvalHours = a.hoursBetween(approvals.map((v) => ({ start: v.createdAt, end: v.publishedAt })));

  res.json({
    data: {
      days,
      from: keys[0],
      to: keys[keys.length - 1],
      daily: {
        newUsers: a.fillSeries(users, keys),
        newListings: a.fillSeries(listings, keys),
        publishedListings: a.fillSeries(published, keys),
        enquiries: a.fillSeries(enquiries, keys),
      },
      listingsByStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])),
      topMakes: topMakes.map((m) => ({ make: m._id, live: m.n })),
      enquiryResponse: {
        total: leadStats.total,
        answeredPercent: a.percent(leadStats.responded, leadStats.total),
        medianMinutes: leadStats.medianMinutes,
        within24hPercent: leadStats.within24hPercent,
      },
      moderation: {
        waiting: pendingCount,
        oldestWaitingHours: oldest ? Math.round(((now - new Date(oldest.updatedAt)) / 3600000) * 10) / 10 : null,
        medianHoursToPublish: a.medianOf(approvalHours),
      },
    },
  });
});

module.exports = { analytics };

// =============================================================
// END OF FILE: backend/src/controllers/adminAnalyticsController.js
// PROJECT: Rotavo Motors
// =============================================================
