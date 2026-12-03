// =============================================================
// FILE: backend/src/controllers/adminPromotionController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Administrator view of promoted listings.
//     GET /api/admin/promotions?page=&limit=   promotions running now
//   Shows what is promoted, by whom, since when and how many days are
//   left, soonest-ending first, so a moderator can spot abuse (one seller
//   crowding the top of search) and switch a promotion off. Switching off
//   uses the existing DELETE /api/vehicles/:id/promote, which is audited
//   and tells the seller. Only display names are shown, never emails.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const promo = require('../services/promotionRules');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, paginatedResponse } = require('../utils/pagination');

function daysLeft(until, now) {
  return Math.max(0, Math.ceil((new Date(until).getTime() - now.getTime()) / 86400000));
}

function shape(v, now) {
  return {
    _id: v._id,
    label: [v.year, v.make, v.model].filter(Boolean).join(' '),
    status: v.status,
    priceAmount: v.priceAmount,
    priceCurrency: v.priceCurrency,
    promotedAt: v.promotedAt,
    promotedUntil: v.promotedUntil,
    daysLeft: daysLeft(v.promotedUntil, now),
    seller: v.seller && v.seller.name ? { _id: v.seller._id, name: v.seller.name } : { _id: v.seller },
    // does it actually appear in the top places of search right now
    inTopSlots: false,
  };
}

const listPromotions = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const now = new Date();
  const filter = { status: 'published', promotedUntil: { $gt: now } };
  const [items, total, top] = await Promise.all([
    Vehicle.find(filter).sort({ promotedUntil: 1 }).skip(p.skip).limit(p.limit)
      .populate('seller', 'name').lean(),
    Vehicle.countDocuments(filter),
    Vehicle.find(filter).sort({ promotedAt: -1 }).limit(promo.PROMOTED_SLOTS).select('_id').lean(),
  ]);
  const topIds = new Set(top.map((t) => String(t._id)));
  const data = items.map((v) => ({ ...shape(v, now), inTopSlots: topIds.has(String(v._id)) }));
  res.json({ ...paginatedResponse(data, total, p), slots: promo.PROMOTED_SLOTS });
});

module.exports = { listPromotions, _internal: { shape, daysLeft } };

// =============================================================
// END OF FILE: backend/src/controllers/adminPromotionController.js
// PROJECT: Rotavo Motors
// =============================================================
