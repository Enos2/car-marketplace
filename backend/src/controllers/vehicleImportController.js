// =============================================================
// FILE: backend/src/controllers/vehicleImportController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   POST /api/vehicles/import   { csv: "<file text>", dryRun?: true }
//   Dealers add many listings at once. Every row becomes a DRAFT (never
//   published; the dealer adds photos and submits each one, and
//   moderation still applies). Only seller accounts with the dealer
//   profile type can import. At most 100 rows per file, and the request
//   body is limited to 100 KB.
//
//   Each row is checked by the real Vehicle model, so an import can do
//   no more than creating listings one by one. With dryRun the rows
//   are checked and nothing is saved. Valid rows are saved even when
//   others fail, and the response lists every problem by line number.
// =============================================================

'use strict';

const Vehicle = require('../models/Vehicle');
const SellerProfile = require('../models/SellerProfile');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const audit = require('../services/auditService');
const csv = require('../services/csvImportService');

const importVehicles = asyncHandler(async (req, res) => {
  if (typeof req.body.csv !== 'string' || !req.body.csv.trim()) throw ApiError.badRequest('Send the file text in "csv"');
  if (req.user.role !== 'admin') {
    const profile = await SellerProfile.findOne({ user: req.userId }).select('sellerType').lean();
    if (!profile || profile.sellerType !== 'dealer') {
      throw new ApiError(403, 'Bulk import is for dealer accounts. Set your seller type to dealer first.', undefined, 'DEALER_ONLY');
    }
  }

  const parsed = csv.buildRows(req.body.csv, {
    enums: {
      condition: Vehicle.CONDITION,
      bodyType: Vehicle.schema.path('bodyType').enumValues,
      fuelType: Vehicle.schema.path('fuelType').enumValues,
      transmission: Vehicle.schema.path('transmission').enumValues,
    },
  });
  if (parsed.fatal) throw ApiError.badRequest(parsed.fatal);

  const results = [];
  const toCreate = [];
  for (const row of parsed.rows) {
    const errors = [...row.errors];
    let doc = null;
    if (errors.length === 0) {
      doc = new Vehicle({ ...row.data, seller: req.userId, status: 'draft' });
      try {
        await doc.validate();
      } catch (v) {
        if (v && v.errors) for (const e of Object.values(v.errors)) errors.push(e.message);
        else errors.push('is not valid');
      }
    }
    if (errors.length === 0) toCreate.push({ line: row.line, doc });
    results.push({ line: row.line, ok: errors.length === 0, errors, warnings: row.warnings });
  }

  const dryRun = req.body.dryRun === true;
  if (!dryRun) {
    for (const item of toCreate) {
      try {
        await item.doc.save();
        const r = results.find((x) => x.line === item.line);
        r.id = item.doc._id;
      } catch (err) {
        const r = results.find((x) => x.line === item.line);
        r.ok = false;
        r.errors.push('could not be saved');
      }
    }
    await audit.record(req, {
      actor: req.userId,
      action: 'vehicles.imported',
      targetType: 'user',
      targetId: req.userId,
      metadata: { rows: results.length, created: results.filter((r) => r.id).length },
    });
  }

  res.status(dryRun ? 200 : 201).json({
    data: {
      dryRun,
      total: results.length,
      valid: results.filter((r) => r.ok).length,
      created: results.filter((r) => r.id).length,
      failed: results.filter((r) => !r.ok).length,
      rows: results,
    },
  });
});

module.exports = { importVehicles };

// =============================================================
// END OF FILE: backend/src/controllers/vehicleImportController.js
// PROJECT: Rotavo Motors
// =============================================================
