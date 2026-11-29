// =============================================================
// FILE: backend/src/controllers/notificationPrefsController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Choose which notifications you receive.
//     GET /api/notifications/preferences   what is muted + what can be muted,
//                                          emailAlerts and which types can be emailed
//     PUT /api/notifications/preferences   { muted: ["message.new", ...], emailAlerts?: true|false }
// =============================================================

'use strict';

const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const prefs = require('../services/notificationPrefsService');
const { EMAILABLE_TYPES } = require('../services/notificationEmailService');

function shapePrefs(u) {
  const np = (u && u.notificationPrefs) || {};
  return {
    muted: np.muted || [],
    emailAlerts: np.emailAlerts === true,
    mutableTypes: prefs.MUTABLE_TYPES,
    emailableTypes: EMAILABLE_TYPES,
  };
}

const getPrefs = asyncHandler(async (req, res) => {
  const u = await User.findById(req.userId).select('notificationPrefs').lean();
  res.json({ data: shapePrefs(u) });
});

const setPrefs = asyncHandler(async (req, res) => {
  const muted = prefs.cleanMuted(req.body.muted);
  const emailAlerts = prefs.cleanEmailAlerts(req.body.emailAlerts);
  const set = { 'notificationPrefs.muted': muted };
  if (emailAlerts !== undefined) set['notificationPrefs.emailAlerts'] = emailAlerts;
  const u = await User.findByIdAndUpdate(req.userId, { $set: set }, { new: true }).select('notificationPrefs').lean();
  res.json({ data: shapePrefs(u) });
});

module.exports = { getPrefs, setPrefs };

// =============================================================
// END OF FILE: backend/src/controllers/notificationPrefsController.js
// PROJECT: Rotavo Motors
// =============================================================
