// =============================================================
// FILE: backend/src/services/activityCsv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Download my security activity": the person's OWN recent security events
//   as a CSV file (no database here; tested).
//
//   Columns: time (ISO, UTC), event (the plain label), needs_attention
//   (yes / no), device (browser and system) and address (shortened). Nothing
//   else from the audit record is included: no ids, no metadata, no raw
//   User-Agent, no full IP address. The rows come from buildActivity(), so the
//   same fixed list of actions applies.
//   Cells are escaped by revenueCsv.cell (a spreadsheet can never run text as a
//   formula); lines end in CRLF; the file starts with a byte-order mark for Excel.
// =============================================================

'use strict';

const { cell } = require('./revenueCsv');

const BOM = '\uFEFF';
const COLUMNS = ['time', 'event', 'needs_attention', 'device', 'address'];

/** @param {{ at?: Date|string, label?: string, attention?: boolean, device?: string, address?: string }[]} items result of buildActivity() */
function buildActivityCsv(items) {
  const rows = (Array.isArray(items) ? items : []).map((i) => [
    i.at ? new Date(i.at).toISOString() : '',
    i.label,
    i.attention ? 'yes' : 'no',
    i.device,
    i.address,
  ]);
  return BOM + [COLUMNS, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { buildActivityCsv, COLUMNS };

// =============================================================
// END OF FILE: backend/src/services/activityCsv.js
// PROJECT: Rotavo Motors
// =============================================================