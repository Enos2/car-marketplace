// =============================================================
// FILE: backend/tests/vehicleHistory.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the seller's history and inspection statements: cleaning, bad
//   input, "same meaning" comparison, the model defaults, and that a seller
//   can write history only through the checked route.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const H = require('../src/services/vehicleHistoryService');
const Vehicle = require('../src/models/Vehicle');
const { pickWritable } = require('../src/controllers/vehicleController')._internal;

const NOW = new Date('2026-12-08T10:00:00Z');

test('cleanHistory: nothing given means everything unknown', () => {
  assert.deepEqual(H.cleanHistory(undefined), H.DEFAULTS);
  assert.deepEqual(H.cleanHistory(null), H.DEFAULTS);
  assert.deepEqual(H.cleanHistory({}), H.DEFAULTS);
});

test('cleanHistory: good answers are kept, strings become numbers and dates, extra keys dropped', () => {
  const out = H.cleanHistory({
    owners: '2', serviceHistory: 'full', accidentFree: 'yes', logbookInHand: 'yes', origin: 'local',
    inspected: 'true', inspectedBy: '  AA   Kenya ', inspectionDate: '2026-11-30', evil: '$where', status: 'published',
  }, NOW);
  assert.deepEqual(out, {
    owners: 2, serviceHistory: 'full', accidentFree: 'yes', logbookInHand: 'yes', origin: 'local',
    inspected: true, inspectedBy: 'AA Kenya', inspectionDate: new Date('2026-11-30T00:00:00.000Z'),
  });
});

test('cleanHistory: who and when are dropped when the car was not inspected', () => {
  const out = H.cleanHistory({ inspected: false, inspectedBy: 'AA Kenya', inspectionDate: '2026-11-30' }, NOW);
  assert.equal(out.inspectedBy, '');
  assert.equal(out.inspectionDate, null);
});

test('cleanHistory: bad values are a 400 with a clear message', () => {
  const bad = [
    { owners: 0 }, { owners: 21 }, { owners: 1.5 }, { owners: 'two' },
    { serviceHistory: 'always' }, { accidentFree: 'maybe' }, { logbookInHand: 1 }, { origin: ['local'] },
    { inspected: 'yes' }, { inspected: true, inspectionDate: '15/03/2026' },
    { inspected: true, inspectionDate: '2026-02-31' }, { inspected: true, inspectionDate: '2027-01-01' },
    { inspected: true, inspectionDate: '1999-01-01' }, { inspected: true, inspectedBy: { $ne: 1 } },
  ];
  for (const input of bad) assert.throws(() => H.cleanHistory(input, NOW), (e) => e.status === 400, JSON.stringify(input));
  assert.throws(() => H.cleanHistory('full', NOW), (e) => e.status === 400);
  assert.throws(() => H.cleanHistory([1], NOW), (e) => e.status === 400);
});

test('cleanHistory: control characters never reach the stored name', () => {
  const out = H.cleanHistory({ inspected: true, inspectedBy: 'A\u0000B\nC' }, NOW);
  assert.equal(out.inspectedBy, 'A B C');
});

test('readHistory and sameHistory: tolerant of junk and compare by meaning', () => {
  assert.deepEqual(H.readHistory({ owners: 99 }), H.DEFAULTS);
  assert.deepEqual(H.readHistory('garbage'), H.DEFAULTS);
  assert.equal(H.sameHistory({ owners: 1, accidentFree: 'yes' }, { accidentFree: 'yes', owners: '1' }), true);
  assert.equal(H.sameHistory({ owners: 1 }, { owners: 2 }), false);
  assert.equal(H.sameHistory(undefined, H.DEFAULTS), true);
});

test('historyFilled counts the six questions', () => {
  assert.equal(H.historyFilled(undefined), 0);
  assert.equal(H.historyFilled({ owners: 1, serviceHistory: 'full', accidentFree: 'no', logbookInHand: 'yes', origin: 'imported', inspected: true }), 6);
  assert.equal(H.historyFilled({ owners: 1, inspected: true }), 2);
});

test('Vehicle model: a new car has an all-unknown history', () => {
  const v = new Vehicle({ make: 'Toyota', model: 'Harrier', year: 2018, priceAmount: 100, priceCurrency: 'KES', mileage: 1, seller: '507f1f77bcf86cd799439011' });
  assert.equal(v.history.serviceHistory, 'unknown');
  assert.equal(v.history.owners, null);
  assert.equal(v.history.inspected, false);
});

test('pickWritable: history is accepted but cleaned; other protected fields still are not', () => {
  const out = pickWritable({ make: 'Toyota', history: { owners: '3', origin: 'imported', hack: 1 }, status: 'published', featured: true });
  assert.equal(out.history.owners, 3);
  assert.equal(out.history.origin, 'imported');
  assert.equal('hack' in out.history, false);
  assert.equal('status' in out, false);
  assert.equal('featured' in out, false);
  assert.throws(() => pickWritable({ history: { owners: 500 } }), (e) => e.status === 400);
});

// =============================================================
// END OF FILE: backend/tests/vehicleHistory.test.js
// PROJECT: Rotavo Motors
// =============================================================
