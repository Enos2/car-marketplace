// =============================================================
// FILE: frontend/tests/viewingOutcome.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller's "Visit done / Buyer did not come" buttons appear only for a
//   confirmed or rescheduled viewing whose start time (Kenya time) has passed,
//   and the page is wired to them. Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canRecordOutcome, viewingStartTime } from '../src/utils/viewingStart.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');
// 2026-12-23 10:00 in Nairobi
const NOW = new Date('2026-12-23T07:00:00Z');
const v = (o = {}) => ({ bookingStatus: 'confirmed', date: '2026-12-23', startTime: '09:00', ...o });

test('start time is read in Kenya time', () => {
  assert.equal(viewingStartTime(v()), Date.UTC(2026, 11, 23, 6, 0));
  assert.equal(viewingStartTime({ date: 'x', startTime: '09:00' }), null);
});

test('buttons only after the start of a confirmed or rescheduled viewing', () => {
  assert.equal(canRecordOutcome(v(), NOW), true);
  assert.equal(canRecordOutcome(v({ bookingStatus: 'rescheduled' }), NOW), true);
  assert.equal(canRecordOutcome(v({ startTime: '10:30' }), NOW), false);
  assert.equal(canRecordOutcome(v({ bookingStatus: 'completed' }), NOW), false);
  assert.equal(canRecordOutcome(v({ bookingStatus: 'no-show' }), NOW), false);
  assert.equal(canRecordOutcome(v({ bookingStatus: 'cancelled-by-buyer' }), NOW), false);
  assert.equal(canRecordOutcome(null, NOW), false);
});

test('the seller page uses the buttons and updates the row', () => {
  const page = read('src/pages/SellerViewings.jsx');
  assert.match(page, /<RecordOutcomeButtons viewing=\{v\} onRecorded=\{recorded\}/);
  const c = read('src/components/RecordOutcomeButtons.jsx');
  assert.match(c, /\/sellers\/me\/viewings\/\$\{viewing\._id\}\/outcome/);
  assert.doesNotMatch(c, /export const/);
});

// =============================================================
// END OF FILE: frontend/tests/viewingOutcome.test.js
// PROJECT: Rotavo Motors
// =============================================================