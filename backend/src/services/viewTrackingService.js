// =============================================================
// FILE: backend/src/services/viewTrackingService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Counts a listing view once per visitor per day, and not for the
//   seller themselves or search-engine and link-preview bots.
//     - isBot(userAgent)
//     - viewKey(vehicleId, ip, userAgent, day, secret)   keyed hash
//     - shouldCount(...)    full decision; records the visit
//   Nothing identifying is stored: only a keyed hash that expires after
//   24 hours (models/ViewMark.js). Models are injectable for tests.
// =============================================================

'use strict';

const { hmacHex } = require('../utils/crypto');

const BOT_PATTERN = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|curl|wget|python-requests|headless/i;

function isBot(userAgent) {
  return !userAgent || BOT_PATTERN.test(String(userAgent));
}

function dayString(now) {
  return new Date(now).toISOString().slice(0, 10);
}

function viewKey(vehicleId, ip, userAgent, day, secret) {
  return hmacHex(secret, `${vehicleId}|${ip || ''}|${String(userAgent || '').slice(0, 200)}|${day}`);
}

/**
 * @returns {Promise<boolean>} true when this view should increase the counter
 */
async function shouldCount({ vehicleId, sellerId, viewerId, ip, userAgent, secret, now = new Date(), ViewMark = require('../models/ViewMark') }) {
  if (isBot(userAgent)) return false;
  if (viewerId && sellerId && String(viewerId) === String(sellerId)) return false;
  const key = viewKey(vehicleId, ip, userAgent, dayString(now), secret);
  try {
    await ViewMark.create({ key });
    return true;
  } catch (err) {
    if (err && err.code === 11000) return false; // already counted today
    return false; // never let tracking break the page
  }
}

module.exports = { isBot, viewKey, dayString, shouldCount };

// =============================================================
// END OF FILE: backend/src/services/viewTrackingService.js
// PROJECT: Rotavo Motors
// =============================================================
