// =============================================================
// FILE: backend/src/controllers/sellerSummaryController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/sellers/me/summary   the seller dashboard summary: what needs
//   attention (including buyer messages left unread, viewings whose outcome is
//   not recorded and reviews without a reply), the last 7 days, running promotions and promotion spend.
//   Only the signed-in seller's own numbers; counts only, no buyer data.
//   The rules are in services/sellerSummaryRules.js and
//   services/sellerSummaryService.js.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const Inquiry = require('../models/Inquiry');
const Offer = require('../models/Offer');
const Payment = require('../models/Payment');
const Viewing = require('../models/Viewing');
const Review = require('../models/Review');
const Message = require('../models/Message');
const Auction = require('../models/Auction');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const { buildSummary } = require('../services/sellerSummaryService');

const getMySummary = asyncHandler(async (req, res) => {
  const data = await buildSummary({
    Vehicle, Inquiry, Offer, Payment, Viewing, Review, Message, sellerId: req.userId, Auction, offsetMinutes: env.VIEWING_TZ_OFFSET_MINUTES,
  });
  res.json({ data });
});

module.exports = { getMySummary };

// =============================================================
// END OF FILE: backend/src/controllers/sellerSummaryController.js
// PROJECT: Rotavo Motors
// =============================================================