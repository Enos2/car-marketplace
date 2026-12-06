// =============================================================
// FILE: backend/src/controllers/recentVehiclesController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   GET /api/vehicles/recent?ids=a,b,c
//   Powers "Recently viewed". The browser remembers which listings the
//   visitor opened (on their own device only; nothing about their browsing
//   is stored on the server) and sends up to 8 ids here. The answer holds
//   the ones that are still live, in the order asked, plus the ids that are
//   gone (sold, removed, expired) so the browser can forget them.
//   Public, read-only, same public fields as every other listing read
//   (no VIN, fraud flags or photo fingerprints). Bad ids are ignored, not
//   an error, so a stale browser list can never break the page.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const asyncHandler = require('../utils/asyncHandler');
const { _internal } = require('./vehicleController');

const MAX_IDS = 8;

/** Up to 8 unique, valid ObjectId strings from ?ids=a,b,c (or repeated ids), in request order. */
function parseRecentIds(query) {
  const raw = query ? query.ids : undefined;
  const parts = (Array.isArray(raw) ? raw : [raw])
    .filter((x) => typeof x === 'string')
    .slice(0, 20) // never process an unbounded list
    .flatMap((s) => s.split(','))
    .map((s) => s.trim())
    .filter((s) => /^[a-f\d]{24}$/i.test(s));
  return [...new Set(parts)].slice(0, MAX_IDS);
}

const listRecent = asyncHandler(async (req, res) => {
  const ids = parseRecentIds(req.query);
  if (!ids.length) return res.json({ data: [], gone: [] });

  const found = await Vehicle.find({ _id: { $in: ids.map((i) => new mongoose.Types.ObjectId(i)) }, status: 'published' })
    .populate('seller', 'name role verificationStatus')
    .lean();
  const byId = new Map(found.map((v) => [String(v._id), v]));
  res.set('Cache-Control', 'no-store');
  return res.json({
    data: ids.map((id) => byId.get(id)).filter(Boolean).map(_internal.toPublic),
    gone: ids.filter((id) => !byId.has(id)),
  });
});

module.exports = { listRecent, parseRecentIds, MAX_IDS };

// =============================================================
// END OF FILE: backend/src/controllers/recentVehiclesController.js
// PROJECT: Rotavo Motors
// =============================================================
