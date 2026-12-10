// =============================================================
// FILE: backend/src/controllers/bulkPriceController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   POST /api/vehicles/bulk-price   { ids: [...], percent: -5, dryRun?: true }
//   Raises or lowers the price of several listings by a percent.
//   Each listing is checked like a normal edit: you must own it (or be
//   dealer staff, or an admin) and it must not be sold or removed.
//   Price is not a field that sends a live listing back to review, so
//   published cars stay online. A price history entry is written, and
//   buyers who saved a car that got cheaper are told, exactly as with a
//   single edit. With dryRun the answer shows what would happen and
//   nothing is saved. One bad listing never blocks the others: every id
//   gets its own result line. The change is audited once.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const team = require('../services/teamService');
const priceInsight = require('../services/priceInsightService');
const { parsePercent, cleanIds, newPrice } = require('../services/bulkPriceService');
const { notifyPriceDrop } = require('../services/alertService');
const audit = require('../services/auditService');
const asyncHandler = require('../utils/asyncHandler');

const LOCKED = ['removed', 'sold'];

const label = (v) => [v.year, v.make, v.model].filter(Boolean).join(' ');

const changePrices = asyncHandler(async (req, res) => {
  const percent = parsePercent(req.body && req.body.percent);
  const ids = cleanIds(req.body && req.body.ids);
  const dryRun = !!(req.body && req.body.dryRun);

  const results = [];
  for (const id of ids) {
    if (!mongoose.Types.ObjectId.isValid(id)) { results.push({ id, ok: false, error: 'Invalid id' }); continue; }
    const vehicle = await Vehicle.findById(id).select('+priceHistory');
    if (!vehicle || vehicle.status === 'removed') { results.push({ id, ok: false, error: 'Listing not found' }); continue; }
    if (!(await team.canManage(vehicle, req))) { results.push({ id, ok: false, error: 'Not your listing' }); continue; }
    if (LOCKED.includes(vehicle.status)) { results.push({ id, ok: false, label: label(vehicle), error: 'This listing can no longer be edited' }); continue; }

    const from = vehicle.priceAmount;
    const to = newPrice(from, percent);
    if (to === null || to === from) {
      results.push({ id, ok: false, label: label(vehicle), error: 'The price would not change' });
      continue;
    }
    const entry = { id, ok: true, label: label(vehicle), currency: vehicle.priceCurrency, from, to };
    if (!dryRun) {
      const previous = { priceAmount: from, priceCurrency: vehicle.priceCurrency };
      vehicle.priceAmount = to;
      vehicle.priceHistory = priceInsight.nextHistory(
        vehicle.priceHistory,
        { ...previous, at: vehicle.publishedAt || vehicle.createdAt },
        { priceAmount: to, priceCurrency: vehicle.priceCurrency }
      );
      try {
        await vehicle.save();
      } catch (err) {
        results.push({ id, ok: false, label: label(vehicle), error: 'Could not save this listing' });
        continue;
      }
      if (vehicle.status === 'published') notifyPriceDrop(vehicle, previous);
    }
    results.push(entry);
  }

  const changed = results.filter((r) => r.ok).length;
  if (!dryRun && changed > 0) {
    await audit.record(req, {
      actor: req.userId,
      action: 'listings.bulk_price',
      targetType: 'user',
      targetId: req.userId,
      metadata: { percent, changed, requested: ids.length },
    });
  }
  res.json({ data: { dryRun, percent, changed, failed: results.length - changed, results } });
});

module.exports = { changePrices };

// =============================================================
// END OF FILE: backend/src/controllers/bulkPriceController.js
// PROJECT: Rotavo Motors
// =============================================================