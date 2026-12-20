// =============================================================
// FILE: backend/src/controllers/languageController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   PATCH /api/account/language  { language: "en" | "sw" }
//   Saves the language that emails and alerts to the signed-in person
//   are written in. Only the person's own record is touched (the id
//   comes from the session, never from the request), and only the one
//   field. Nothing else about the account is changed or returned.
// =============================================================

'use strict';

const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { isSupported } = require('../services/languagePrefs');

const setLanguage = asyncHandler(async (req, res) => {
  const language = req.body && req.body.language;
  if (!isSupported(language)) throw new ApiError(400, 'Choose English or Kiswahili');
  await User.updateOne({ _id: req.userId }, { $set: { language } });
  res.json({ language });
});

module.exports = { setLanguage };

// =============================================================
// END OF FILE: backend/src/controllers/languageController.js
// PROJECT: Rotavo Motors
// =============================================================