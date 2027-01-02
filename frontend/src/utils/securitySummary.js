// =============================================================
// FILE: frontend/src/utils/securitySummary.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Turns the admin security warnings into one short line and a colour for
//   the banner on the admin dashboard. Numbers only: it never repeats a
//   warning's text, so no name (or anything else inside a message) is copied
//   onto the dashboard.
//
//   summariseWarnings(warnings, lockedNow)
//     -> { tone: 'ok' | 'info' | 'warn', text, warn, info, locked }
// =============================================================

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function summariseWarnings(warnings, lockedNow) {
  const list = Array.isArray(warnings) ? warnings : [];
  const warn = list.filter((w) => w && w.level === 'warn').length;
  const info = list.filter((w) => w && w.level !== 'warn').length;
  const locked = Number.isFinite(Number(lockedNow)) && Number(lockedNow) > 0 ? Math.floor(Number(lockedNow)) : 0;

  const parts = [];
  if (warn > 0) parts.push(plural(warn, 'warning needs', 'warnings need') + ' attention');
  if (info > 0) parts.push(plural(info, 'note to read', 'notes to read'));
  const text = parts.length > 0 ? parts.join(', ') : 'No security warnings';
  const tone = warn > 0 ? 'warn' : info > 0 ? 'info' : 'ok';
  return { tone, text, warn, info, locked };
}

// =============================================================
// END OF FILE: frontend/src/utils/securitySummary.js
// PROJECT: Rotavo Motors
// =============================================================