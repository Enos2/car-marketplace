// =============================================================
// FILE: backend/src/services/alertService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer alerts for Rotavo Motors.
//
//     1. Saved-search alerts: when a listing goes live, every saved
//        search that has "notify me" switched on is checked. A buyer
//        whose search matches gets ONE in-app notification (even if
//        several of their searches match the same car).
//     2. Price-drop alerts: when a seller lowers the price of a live
//        listing, everyone who favourited it is notified.
//        A buyer who set a target price on the saved car (services/targetPrice.js)
//        gets one special "target reached" message instead, once.
//     Prices are stored in minor units (cents); messages show whole shillings
//     or dollars (formatMinor).
//
//   Rules that keep this safe:
//     - Always best-effort. A failure here is logged and swallowed so
//       it can never break moderation or a seller's edit.
//     - The seller of a car is never alerted about their own car.
//     - A saved search with no filters at all never alerts (it would
//       match every listing and spam the buyer).
//     - Matching is done in memory on plain values, never by building
//       a database query from stored filters, so a stored filter can
//       not inject a query operator.
//     - At most MAX_SEARCHES_SCANNED searches and MAX_FAVORITES_SCANNED
//       favourites are processed per event.
//
//   The matcher (vehicleMatchesFilters) and the price helpers are pure
//   functions so they can be unit-tested without a database.
// =============================================================

'use strict';

const SavedSearch = require('../models/SavedSearch');
const Favorite = require('../models/Favorite');
const { notify } = require('./notificationService');
const { isReached } = require('./targetPrice');
const logger = require('../utils/logger');

const MAX_SEARCHES_SCANNED = 2000;
const MAX_FAVORITES_SCANNED = 1000;

// Filter keys that actually narrow results ("sort" does not).
const FILTER_KEYS = [
  'q', 'make', 'model', 'bodyType', 'fuelType', 'transmission', 'condition',
  'county', 'minPrice', 'maxPrice', 'minYear', 'maxYear', 'minMileage', 'maxMileage',
];

// ---------- small helpers ------------------------------------
function text(value) {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

function intOrNull(value) {
  const v = Array.isArray(value) ? value[0] : value;
  if (v === undefined || v === null || v === '') return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

function plain(vehicle) {
  return vehicle && typeof vehicle.toObject === 'function' ? vehicle.toObject() : vehicle;
}

/** 1250000 -> "1,250,000" (deterministic, no locale data needed). */
function formatAmount(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Prices are stored in minor units (cents); people read whole shillings or dollars. */
function formatMinor(n) {
  return formatAmount(Math.round((Number(n) || 0) / 100));
}

function vehicleTitle(v) {
  return [v.year, v.make, v.model].filter(Boolean).join(' ');
}

/**
 * True when at least one real filter is set. Only plain text and
 * number values count: an object such as {"$ne": null} narrows
 * nothing, so it must not make a search look "filtered" (it would
 * match every new listing).
 */
function hasAnyFilter(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return false;
  return FILTER_KEYS.some((k) => {
    const v = filters[k];
    if (typeof v === 'number') return Number.isFinite(v);
    return typeof v === 'string' && v.trim() !== '';
  });
}

// ---------- matching (pure) ----------------------------------
function inRange(value, min, max) {
  if (min === null && max === null) return true;
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (min !== null && value < min) return false;
  if (max !== null && value > max) return false;
  return true;
}

/**
 * Does this vehicle satisfy a saved search's filters?
 * Mirrors the filters of GET /api/vehicles (see vehicleController).
 * @param {object} vehicle plain vehicle object
 * @param {object} filters saved-search filters
 * @returns {boolean}
 */
function vehicleMatchesFilters(vehicle, filters) {
  const v = plain(vehicle);
  if (!v || !hasAnyFilter(filters)) return false;

  const exact = [
    ['make', v.make],
    ['model', v.model],
    ['bodyType', v.bodyType],
    ['fuelType', v.fuelType],
    ['transmission', v.transmission],
    ['condition', v.condition],
    ['county', v.location && v.location.county],
  ];
  for (const [key, actual] of exact) {
    const wanted = text(filters[key]);
    if (wanted && text(actual) !== wanted) return false;
  }

  if (!inRange(v.year, intOrNull(filters.minYear), intOrNull(filters.maxYear))) return false;
  if (!inRange(v.priceAmount, intOrNull(filters.minPrice), intOrNull(filters.maxPrice))) return false;
  if (!inRange(v.mileage, intOrNull(filters.minMileage), intOrNull(filters.maxMileage))) return false;

  const q = text(filters.q);
  if (q) {
    const haystack = [v.make, v.model, v.trim, v.description].map(text).join(' ');
    // Every word the buyer typed must appear somewhere in the listing.
    if (!q.split(/\s+/).every((word) => haystack.includes(word))) return false;
  }
  return true;
}

// ---------- price drop (pure) --------------------------------
/**
 * @param {{ priceAmount: number, priceCurrency: string }} before
 * @param {{ priceAmount: number, priceCurrency: string }} after
 * @returns {{ dropped: boolean, percent: number }}
 */
function describePriceChange(before, after) {
  if (!before || !after) return { dropped: false, percent: 0 };
  if (before.priceCurrency !== after.priceCurrency) return { dropped: false, percent: 0 };
  const from = Number(before.priceAmount);
  const to = Number(after.priceAmount);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to < 0 || to >= from) {
    return { dropped: false, percent: 0 };
  }
  return { dropped: true, percent: Math.round(((from - to) / from) * 100) };
}

// ---------- alerts (database) --------------------------------
/**
 * Alert buyers whose saved searches match a newly live listing.
 * @param {object} vehicle the vehicle that just went live
 * @param {{ SavedSearchModel?: object, notifyFn?: Function }} [deps] test seams
 * @returns {Promise<number>} how many buyers were alerted
 */
async function notifyMatchingSavedSearches(vehicle, deps = {}) {
  const SavedSearchModel = deps.SavedSearchModel || SavedSearch;
  const notifyFn = deps.notifyFn || notify;
  try {
    const v = plain(vehicle);
    if (!v || !v._id) return 0;

    const searches = await SavedSearchModel.find({
      notifyOnMatch: true,
      user: { $ne: v.seller },
    })
      .sort({ createdAt: -1 })
      .limit(MAX_SEARCHES_SCANNED)
      .select('user name filters')
      .lean();

    const alertedUsers = new Set();
    const matchedSearchIds = [];

    for (const s of searches) {
      const userId = String(s.user);
      if (alertedUsers.has(userId)) continue;
      if (!vehicleMatchesFilters(v, s.filters)) continue;

      alertedUsers.add(userId);
      matchedSearchIds.push(s._id);
      await notifyFn(s.user, {
        type: 'alert.savedSearch',
        title: `New match: ${vehicleTitle(v)}`,
        body: `Matches your saved search "${String(s.name || '').slice(0, 60)}" at ${v.priceCurrency} ${formatMinor(v.priceAmount)}.`,
        link: `/vehicles/${v._id}`,
      });
    }

    if (matchedSearchIds.length > 0) {
      await SavedSearchModel.updateMany(
        { _id: { $in: matchedSearchIds } },
        { $set: { lastNotifiedAt: new Date() } }
      );
    }
    return alertedUsers.size;
  } catch (err) {
    logger.warn('Saved-search alerts failed (non-fatal)', { reason: err.message });
    return 0;
  }
}

/**
 * Alert everyone who favourited a listing that just got cheaper.
 * @param {object} vehicle the vehicle AFTER the change
 * @param {{ priceAmount: number, priceCurrency: string }} previous the price BEFORE the change
 * @param {{ FavoriteModel?: object, notifyFn?: Function }} [deps] test seams
 * @returns {Promise<number>} how many buyers were alerted
 */
async function notifyPriceDrop(vehicle, previous, deps = {}) {
  const FavoriteModel = deps.FavoriteModel || Favorite;
  const notifyFn = deps.notifyFn || notify;
  try {
    const v = plain(vehicle);
    if (!v || !v._id) return 0;

    const change = describePriceChange(previous, v);
    if (!change.dropped) return 0;

    const favorites = await FavoriteModel.find({
      vehicle: v._id,
      user: { $ne: v.seller },
    })
      .limit(MAX_FAVORITES_SCANNED)
      .select('user targetAmount targetCurrency targetNotifiedAt')
      .lean();

    const reachedIds = [];
    for (const f of favorites) {
      // A buyer who set a target price is told when it is reached (once), instead of the general drop message.
      if (isReached(f, v)) {
        reachedIds.push(f._id);
        await notifyFn(f.user, {
          type: 'alert.priceDrop',
          title: `Your target price was reached: ${vehicleTitle(v)}`,
          body: `Now ${v.priceCurrency} ${formatMinor(v.priceAmount)}. Your target was ${v.priceCurrency} ${formatMinor(f.targetAmount)}.`,
          link: `/vehicles/${v._id}`,
        });
        continue;
      }
      await notifyFn(f.user, {
        type: 'alert.priceDrop',
        title: `Price drop: ${vehicleTitle(v)}`,
        body: `Now ${v.priceCurrency} ${formatMinor(v.priceAmount)}, down ${change.percent}% from ${formatMinor(previous.priceAmount)}.`,
        link: `/vehicles/${v._id}`,
      });
    }
    if (reachedIds.length && typeof FavoriteModel.updateMany === 'function') {
      await FavoriteModel.updateMany({ _id: { $in: reachedIds } }, { $set: { targetNotifiedAt: new Date() } });
    }
    return favorites.length;
  } catch (err) {
    logger.warn('Price-drop alerts failed (non-fatal)', { reason: err.message });
    return 0;
  }
}

module.exports = {
  MAX_SEARCHES_SCANNED,
  MAX_FAVORITES_SCANNED,
  hasAnyFilter,
  vehicleMatchesFilters,
  describePriceChange,
  formatAmount,
  formatMinor,
  notifyMatchingSavedSearches,
  notifyPriceDrop,
};

// =============================================================
// END OF FILE: backend/src/services/alertService.js
// =============================================================