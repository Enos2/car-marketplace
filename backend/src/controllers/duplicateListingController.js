// =============================================================
// FILE: backend/src/controllers/duplicateListingController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   POST /api/vehicles/:id/duplicate
//   Creates a new DRAFT from an existing listing (see
//   services/duplicateListingService.js for what is and is not copied).
//   Allowed for the owner, an administrator, or dealer staff, like editing.
//   The copy always belongs to the original's seller, is a draft, has no
//   photos and goes through the usual review when submitted. A seller can
//   hold at most MAX_DRAFTS drafts.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const team = require('../services/teamService');
const { MAX_DRAFTS, buildCopy } = require('../services/duplicateListingService');
const audit = require('../services/auditService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { _internal } = require('./vehicleController');

const duplicateListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');

  const source = await Vehicle.findById(id);
  if (!source) throw ApiError.notFound('Vehicle not found');
  if (!(await team.canManage(source, req))) throw ApiError.forbidden('Not your listing');
  if (source.status === 'removed') throw ApiError.notFound('Vehicle not found');

  const drafts = await Vehicle.countDocuments({ seller: source.seller, status: 'draft' });
  if (drafts >= MAX_DRAFTS) {
    throw ApiError.badRequest(`You already have ${MAX_DRAFTS} drafts. Submit or delete some first.`);
  }

  const copy = await Vehicle.create({ ...buildCopy(source), seller: source.seller, status: 'draft' });
  await audit.record(req, {
    actor: req.userId,
    action: 'listing.duplicate',
    targetType: 'vehicle',
    targetId: copy._id,
    metadata: { from: String(source._id) },
  });
  res.status(201).json({ data: _internal.forOwner(copy) });
});

module.exports = { duplicateListing };

// =============================================================
// END OF FILE: backend/src/controllers/duplicateListingController.js
// PROJECT: Rotavo Motors
// =============================================================