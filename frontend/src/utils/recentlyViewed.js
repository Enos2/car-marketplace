// =============================================================
// FILE: frontend/src/utils/recentlyViewed.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The cars a visitor opened lately, for the "Recently viewed" strip.
//   Kept in localStorage on this device only (the server never learns
//   what you browsed; it is only asked to show the cars you name). Newest
//   first, no duplicates, at most 8 ids. Storage can be blocked or full, so
//   every access is wrapped and the list falls back to memory. Only vehicle
//   ids are stored, never personal data.
// =============================================================

export const RECENT_MAX = 8;
const KEY = 'rm:recent';
const ID = /^[a-f\d]{24}$/i;

let memory = [];

function clean(list) {
  return Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, RECENT_MAX) : [];
}

export function getRecentlyViewed() {
  try {
    const raw = window.localStorage.getItem(KEY);
    return clean(raw ? JSON.parse(raw) : []);
  } catch {
    return memory;
  }
}

function write(list) {
  memory = list;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: the in-memory copy is used */
  }
}

/** Put this car first in the list (moves it up if it was already there). */
export function recordViewed(id) {
  if (typeof id !== 'string' || !ID.test(id)) return;
  write(clean([id, ...getRecentlyViewed().filter((x) => x !== id)]));
}

/** Forget these ids (cars that are no longer for sale). */
export function forgetViewed(ids) {
  const drop = new Set(ids);
  write(getRecentlyViewed().filter((x) => !drop.has(x)));
}

export function clearViewed() {
  write([]);
}

// =============================================================
// END OF FILE: frontend/src/utils/recentlyViewed.js
// PROJECT: Rotavo Motors
// =============================================================
