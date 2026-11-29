// =============================================================
// FILE: frontend/src/utils/compareList.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The list of vehicles a visitor has chosen to compare (2 to 4).
//   Kept in sessionStorage so it survives page changes but not a new
//   browser session. Storage can be blocked or full, so every access
//   is wrapped and the list falls back to memory. Only vehicle ids
//   are stored, never personal data.
// =============================================================

export const COMPARE_MAX = 4;
const KEY = 'rm:compare';

let memory = [];
const listeners = new Set();

function read() {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x)).slice(0, COMPARE_MAX) : [];
  } catch {
    return memory;
  }
}

let snapshot = [];

function write(list) {
  memory = list;
  snapshot = list;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: the in-memory copy is used */
  }
  listeners.forEach((fn) => fn());
}

snapshot = read();

export function getCompareList() {
  return snapshot;
}

export function subscribeCompare(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Add or remove an id. Returns false when the list is full and nothing changed. */
export function toggleCompare(id) {
  const list = read();
  if (list.includes(id)) {
    write(list.filter((x) => x !== id));
    return true;
  }
  if (list.length >= COMPARE_MAX) return false;
  write([...list, id]);
  return true;
}

export function clearCompare() {
  write([]);
}

// =============================================================
// END OF FILE: frontend/src/utils/compareList.js
// PROJECT: Rotavo Motors
// =============================================================
