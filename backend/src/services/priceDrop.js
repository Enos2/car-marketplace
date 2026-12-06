// =============================================================
// FILE: backend/src/services/priceDrop.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Price drop" badge rules (pure, no database).
//
//   computeDrop(history) looks at the LAST price change only. If the newest
//   entry is lower than the one before it (same currency) it returns
//   { percent, at }. A rise, equal price, a currency change or a history
//   shorter than 2 entries returns null (the badge is cleared).
//   Drops under MIN_PERCENT are ignored so tiny edits do not earn a badge.
//
//   isRecentDrop(vehicle, now) is true while the badge should show
//   (BADGE_DAYS after the drop).
// =============================================================

'use strict';

const MIN_PERCENT = 2;
const BADGE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

function computeDrop(history) {
  const list = Array.isArray(history) ? history : [];
  if (list.length < 2) return null;
  const prev = list[list.length - 2];
  const last = list[list.length - 1];
  if (!prev || !last || prev.currency !== last.currency) return null;
  if (!(prev.amount > 0) || !(last.amount < prev.amount)) return null;
  const percent = Math.round(((prev.amount - last.amount) / prev.amount) * 1000) / 10;
  if (percent < MIN_PERCENT) return null;
  return { percent, at: last.at ? new Date(last.at) : new Date() };
}

function isRecentDrop(vehicle, now = new Date()) {
  if (!vehicle || !vehicle.priceDroppedAt || !(vehicle.priceDropPercent > 0)) return false;
  const age = now.getTime() - new Date(vehicle.priceDroppedAt).getTime();
  return age >= 0 && age <= BADGE_DAYS * DAY_MS;
}

module.exports = { computeDrop, isRecentDrop, MIN_PERCENT, BADGE_DAYS };

// =============================================================
// END OF FILE: backend/src/services/priceDrop.js
// PROJECT: Rotavo Motors
// =============================================================
