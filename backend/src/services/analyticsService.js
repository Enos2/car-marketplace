// =============================================================
// FILE: backend/src/services/analyticsService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Helpers for the admin analytics page. Pure functions.
//     - parseDays(raw)           7 to 90, default 30
//     - dayKeys(days, now)       ["2026-11-01", ..., today] in UTC
//     - fillSeries(rows, keys)   one number per day, zero where no data
//     - medianOf(numbers)
//     - hoursBetween(pairs)      approval-time style measurements
//   All days are UTC days.
// =============================================================

'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDays(raw) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return 30;
  return Math.min(90, Math.max(7, n));
}

function dayKeys(days, now = new Date()) {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const keys = [];
  for (let i = days - 1; i >= 0; i -= 1) keys.push(new Date(end - i * DAY_MS).toISOString().slice(0, 10));
  return keys;
}

/**
 * @param {Array<{_id:string, n:number}>} rows result of a $group by day
 * @param {string[]} keys from dayKeys
 * @returns {Array<{day:string, count:number}>}
 */
function fillSeries(rows, keys) {
  const by = new Map((Array.isArray(rows) ? rows : []).map((r) => [r._id, Number(r.n) || 0]));
  return keys.map((day) => ({ day, count: by.get(day) || 0 }));
}

function medianOf(values) {
  const v = (Array.isArray(values) ? values : []).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round(((v[mid - 1] + v[mid]) / 2) * 10) / 10;
}

/** Hours from each pair's start to end; negative or missing pairs are ignored. */
function hoursBetween(pairs) {
  const out = [];
  for (const p of Array.isArray(pairs) ? pairs : []) {
    if (!p || !p.start || !p.end) continue;
    const h = (new Date(p.end).getTime() - new Date(p.start).getTime()) / 3600000;
    if (Number.isFinite(h) && h >= 0) out.push(Math.round(h * 10) / 10);
  }
  return out;
}

function percent(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

module.exports = { parseDays, dayKeys, fillSeries, medianOf, hoursBetween, percent };

// =============================================================
// END OF FILE: backend/src/services/analyticsService.js
// PROJECT: Rotavo Motors
// =============================================================
