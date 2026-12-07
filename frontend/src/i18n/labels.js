// =============================================================
// FILE: frontend/src/i18n/labels.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Translates the fixed vehicle values the server stores in English
//   (fuel, transmission, condition, body type). The server value is never
//   changed: only what the visitor reads. An unknown value is shown with a
//   capital letter instead of a raw key.
//     enumLabel(t, 'fuel', 'petrol')  ->  "Petroli" in Kiswahili
// =============================================================

const GROUPS = { bodyType: 'body', fuelType: 'fuel', transmission: 'trans', condition: 'cond' };

function cap(s) {
  return s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '—';
}

/** @param {(key:string)=>string} t  @param {string} group body|fuel|trans|cond */
export function enumLabel(t, group, value) {
  if (!value) return '—';
  const key = `${group}.${value}`;
  const text = t(key);
  return text === key ? cap(value) : text;
}

/** For a filter name such as "fuelType": the group used by enumLabel, or null. */
export function groupForFilter(filterKey) {
  return GROUPS[filterKey] || null;
}

// =============================================================
// END OF FILE: frontend/src/i18n/labels.js
// PROJECT: Rotavo Motors
// =============================================================
