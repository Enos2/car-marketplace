// =============================================================
// FILE: backend/tests/sellerSummaryViewings.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard's "needs your attention" list also shows viewings that
//   already started but have no outcome recorded. Counts only; every query is
//   limited to the seller; the old call without a Viewing model still works.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

// 2026-12-24 10:00 Nairobi = 07:00 UTC
const now = new Date('2026-12-24T07:00:00Z');

function world(viewings) {
  const calls = [];
  const zero = async () => 0;
  return {
    calls,
    Offer: { countDocuments: zero },
    Inquiry: { countDocuments: zero },
    Vehicle: { countDocuments: zero, find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }) },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    Viewing: {
      find: (f) => { calls.push(f); return { select() { return this; }, limit() { return this; }, lean: async () => viewings }; },
    },
  };
}

test('rule: singular and plural, medium severity, links to the viewings page', () => {
  const one = rules.buildAttention({ viewingsToRecord: 1 })[0];
  assert.equal(one.code, 'record_viewings');
  assert.equal(one.severity, 'medium');
  assert.match(one.text, /^1 viewing has passed\. Record how it went$/);
  assert.equal(one.link, '/seller/viewings');
  assert.match(rules.buildAttention({ viewingsToRecord: 3 })[0].text, /^3 viewings have passed\. Record how they went$/);
  assert.deepEqual(rules.buildAttention({ viewingsToRecord: 0 }), []);
});

test('rule: sits between new enquiries and expiring listings', () => {
  const codes = rules.buildAttention({ expiringListings: 1, viewingsToRecord: 1, newEnquiries: 1, drafts: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['new_enquiries', 'record_viewings', 'expiring']);
});

test('service: only viewings whose start time has passed are counted, and the query is the seller\'s', async () => {
  const w = world([
    { date: '2026-12-23', startTime: '15:00' }, // yesterday: counts
    { date: '2026-12-24', startTime: '09:00' }, // today, already started: counts
    { date: '2026-12-24', startTime: '14:00' }, // today, later: does not count
  ]);
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  const item = out.attention.find((i) => i.code === 'record_viewings');
  assert.equal(item.count, 2);
  assert.equal(w.calls[0].seller, 's1');
  assert.deepEqual(w.calls[0].bookingStatus, { $in: ['confirmed', 'rescheduled'] });
  assert.equal(w.calls[0].date.$lte, '2026-12-24');
});

test('service: without a Viewing model nothing changes', async () => {
  const w = world([]);
  delete w.Viewing;
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.ok(!out.attention.some((i) => i.code === 'record_viewings'));
});

test('controller passes the Viewing model and the time zone offset', () => {
  const c = fs.readFileSync(path.join(__dirname, '..', 'src/controllers/sellerSummaryController.js'), 'utf8');
  assert.match(c, /Viewing(, Review)?(, Message)?, sellerId: req\.userId(, Auction)?, offsetMinutes: env\.VIEWING_TZ_OFFSET_MINUTES/);
});

// =============================================================
// END OF FILE: backend/tests/sellerSummaryViewings.test.js
// PROJECT: Rotavo Motors
// =============================================================