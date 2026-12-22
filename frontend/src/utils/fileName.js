// =============================================================
// FILE: frontend/src/utils/fileName.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   safeFileName(base, ext)  a download name that cannot hold a path or odd
//                            characters: letters, digits, dash and underscore
//                            only, at most 40 characters, then the extension.
//   Used by services/downloads.js for the calendar and CSV downloads.
// =============================================================

export function safeFileName(base, ext) {
  const clean = String(base == null ? '' : base).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'file';
  const e = String(ext == null ? '' : ext).replace(/[^A-Za-z0-9]/g, '').slice(0, 8);
  return e ? `${clean}.${e}` : clean;
}

// =============================================================
// END OF FILE: frontend/src/utils/fileName.js
// PROJECT: Rotavo Motors
// =============================================================