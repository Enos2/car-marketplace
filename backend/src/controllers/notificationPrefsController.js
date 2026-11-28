// =============================================================
// FILE: backend/src/controllers/notificationPrefsController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Choose which notifications you receive.
//     GET /api/notifications/preferences   what is muted + what can be muted
//     PUT /api/notifications/preferences   { muted: ["message.new", ...] }
// =============================================================

'use strict';

const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const prefs = require('../services/notificationPrefsService');

const getPrefs = asyncHandler(async (req, res) => {
  const u = await User.findById(req.userId).select('notificationPrefs').lean();
  res.json({ data: { muted: (u && u.notificationPrefs && u.notificationPrefs.muted) || [], mutableTypes: prefs.MUTABLE_TYPES } });
});

const setPrefs = asyncHandler(async (req, res) => {
  const muted = prefs.cleanMuted(req.body.muted);
  await User.updateOne({ _id: req.userId }, { $set: { 'notificationPrefs.muted': muted } });
  res.json({ data: { muted, mutableTypes: prefs.MUTABLE_TYPES } });
});

module.exports = { getPrefs, setPrefs };

// =============================================================
// END OF FILE: backend/src/controllers/notificationPrefsController.js
// PROJECT: Rotavo Motors
// =============================================================
