// =============================================================
// FILE: frontend/src/utils/targetPrice.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Small helpers for the "tell me at this price" control on a saved car.
//   Prices are stored in minor units (cents), people type whole shillings
//   or dollars.
//
//   parseTargetInput(text)  "3,500,000" -> 350000000 (minor units), or null
//                           when it is not a whole number above 0.
//   describeSince(change)   what to say about the price since it was saved:
//                           { kind: 'down' | 'up' | 'same', pct } or null.
// =============================================================

const MAX_MAJOR = 100_000_000; // whole shillings or dollars; the server enforces its own limit too

export function parseTargetInput(text) {
  const cleaned = String(text == null ? '' : text).replace(/[,\s]/g, '');
  if (!/^\d{1,12}$/.test(cleaned)) return null;
  const major = Number(cleaned);
  if (!(major > 0) || major > MAX_MAJOR) return null;
  return major * 100;
}

export function describeSince(change) {
  if (!change || typeof change.percent !== 'number' || Number.isNaN(change.percent)) return null;
  if (change.percent < 0) return { kind: 'down', pct: Math.abs(change.percent) };
  if (change.percent > 0) return { kind: 'up', pct: change.percent };
  return { kind: 'same', pct: 0 };
}

// =============================================================
// END OF FILE: frontend/src/utils/targetPrice.js
// PROJECT: Rotavo Motors
// =============================================================