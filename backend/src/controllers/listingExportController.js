// =============================================================
// FILE: backend/src/controllers/listingExportController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/vehicles/mine/export.csv
//   Downloads the signed-in seller's listings (every status except removed,
//   newest first, at most 2000) as a CSV file that the CSV import can read
//   back. Dealer staff add ?dealer=<owner id> to export the dealer's stock.
//   The download is audited and never cached.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const team = require('../services/teamService');
const { buildListingsCsv } = require('../services/listingExportCsv');
const audit = require('../services/auditService');
const asyncHandler = require('../utils/asyncHandler');

const MAX_ROWS = 2000;

const exportMyListings = asyncHandler(async (req, res) => {
  const dealerId = await team.resolveDealer(req, req.query.dealer);
  const vehicles = await Vehicle.find({ seller: dealerId, status: { $ne: 'removed' } })
    .sort({ updatedAt: -1 })
    .limit(MAX_ROWS)
    .lean();

  await audit.record(req, {
    actor: req.userId,
    action: 'vehicles.exported',
    targetType: 'user',
    targetId: dealerId,
    metadata: { rows: vehicles.length },
  });
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="rotavo-listings-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Cache-Control': 'no-store',
  });
  res.send(buildListingsCsv(vehicles));
});

module.exports = { exportMyListings, MAX_ROWS };

// =============================================================
// END OF FILE: backend/src/controllers/listingExportController.js
// PROJECT: Rotavo Motors
// =============================================================