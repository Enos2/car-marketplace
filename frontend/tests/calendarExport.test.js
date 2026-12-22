// =============================================================
// FILE: frontend/tests/calendarExport.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the two downloads added in this batch: "Add to calendar" on a
//   viewing and "Download CSV" on the recent security activity. File names are
//   made safe, the calendar button is offered only for confirmed or
//   rescheduled bookings, and the buttons are wired into the pages.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeFileName } from '../src/utils/fileName.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

test('safeFileName keeps only safe characters and adds the extension', () => {
  assert.equal(safeFileName('rotavo-viewing-VM-2026-0001', 'ics'), 'rotavo-viewing-VM-2026-0001.ics');
  assert.equal(safeFileName('../../x"\r\n y', 'csv'), 'xy.csv');
  assert.equal(safeFileName('', 'ics'), 'file.ics');
  assert.equal(safeFileName(null, '.ics'), 'file.ics');
  assert.equal(safeFileName('a'.repeat(80), 'csv').length, 44);
});

test('the downloads call the right routes as blobs', () => {
  const src = read('src/services/downloads.js');
  assert.match(src, /api\.get\(`\/viewings\/\$\{encodeURIComponent\(viewingId\)\}\/calendar\.ics`, \{ responseType: 'blob' \}\)/);
  assert.match(src, /api\.get\('\/auth\/activity\.csv', \{ responseType: 'blob' \}\)/);
});

test('the calendar button is offered only for confirmed or rescheduled bookings', () => {
  const src = read('src/components/AddToCalendarButton.jsx');
  assert.match(src, /CALENDAR_STATUSES = \['confirmed', 'rescheduled'\]/);
  assert.match(src, /if \(!viewing \|\| !CALENDAR_STATUSES\.includes\(viewing\.bookingStatus\)\) return null;/);
});

test('the buttons are wired into the pages', () => {
  assert.match(read('src/pages/MyViewings.jsx'), /<AddToCalendarButton viewing=\{v\} \/>/);
  assert.match(read('src/pages/SellerViewings.jsx'), /<AddToCalendarButton viewing=\{v\} \/>/);
  assert.match(read('src/pages/AccountSecurity.jsx'), /status=\{<ActivityExportButton \/>\}/);
});

// =============================================================
// END OF FILE: frontend/tests/calendarExport.test.js
// PROJECT: Rotavo Motors
// =============================================================