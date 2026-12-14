// =============================================================
// FILE: backend/src/controllers/unsubscribeController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   POST /api/unsubscribe   { token }
//   The page behind the "stop these emails" link in the weekly digests.
//   A valid, unexpired token switches OFF email alerts for that account.
//   It works without signing in (people open emails on any device), only
//   ever turns alerts off (never on), and does the same thing when run
//   twice. An invalid or expired link gets one generic answer, so the
//   endpoint cannot be used to find out who has an account.
// =============================================================

'use strict';

const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyUnsubscribeToken } = require('../services/unsubscribeToken');

const unsubscribe = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const checked = verifyUnsubscribeToken(body.token);
  if (!checked.ok) throw ApiError.badRequest('This link is not valid any more. Sign in and open your notification settings to change your emails.');
  await User.updateOne({ _id: checked.userId }, { $set: { 'notificationPrefs.emailAlerts': false } });
  res.json({ data: { ok: true } });
});

module.exports = { unsubscribe };

// =============================================================
// END OF FILE: backend/src/controllers/unsubscribeController.js
// PROJECT: Rotavo Motors
// =============================================================