// =============================================================
// FILE: backend/tests/slots.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Unit tests for utils/slots.js, the logic that stops two buyers
//   booking overlapping viewing times. Key rule: two bookings that
//   share ANY 5-minute bucket must share a slot key, so the
//   database unique index rejects the second one.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../src/utils/slots');

test('timeToMinutes parses valid times and rejects bad ones', () => {
  assert.equal(s.timeToMinutes('09:30'), 570);
  assert.ok(Number.isNaN(s.timeToMinutes('24:00')));
  assert.ok(Number.isNaN(s.timeToMinutes('9:30')));
  assert.ok(Number.isNaN(s.timeToMinutes('abc')));
});

test('intervalsOverlap treats touching slots as NOT overlapping', () => {
  assert.equal(s.intervalsOverlap('09:00', '10:00', '10:00', '11:00'), false);
  assert.equal(s.intervalsOverlap('09:00', '10:00', '09:30', '10:30'), true);
  assert.equal(s.intervalsOverlap('09:00', '12:00', '10:00', '11:00'), true);
  assert.equal(s.intervalsOverlap('09:00', '10:00', 'bad', '11:00'), false);
});

test('slotKeysFor: overlapping bookings with different start times share a key', () => {
  const a = s.slotKeysFor({ seller: 's1', date: '2026-12-01', startTime: '09:00', endTime: '10:00' });
  const b = s.slotKeysFor({ seller: 's1', date: '2026-12-01', startTime: '09:30', endTime: '10:30' });
  assert.equal(a.length, 12);
  assert.ok(a.some((k) => b.includes(k)), 'overlap must collide');
});

test('slotKeysFor: back-to-back bookings do not collide', () => {
  const a = s.slotKeysFor({ seller: 's1', date: '2026-12-01', startTime: '09:00', endTime: '10:00' });
  const b = s.slotKeysFor({ seller: 's1', date: '2026-12-01', startTime: '10:00', endTime: '11:00' });
  assert.ok(!a.some((k) => b.includes(k)));
});

test('slotKeysFor: different sellers or dates never collide', () => {
  const base = { startTime: '09:00', endTime: '10:00' };
  const a = s.slotKeysFor({ seller: 's1', date: '2026-12-01', ...base });
  const other = s.slotKeysFor({ seller: 's2', date: '2026-12-01', ...base });
  const next = s.slotKeysFor({ seller: 's1', date: '2026-12-02', ...base });
  assert.ok(!a.some((k) => other.includes(k)));
  assert.ok(!a.some((k) => next.includes(k)));
});

test('slotKeysFor returns [] for invalid times', () => {
  assert.deepEqual(s.slotKeysFor({ seller: 's', date: 'd', startTime: '10:00', endTime: '09:00' }), []);
  assert.deepEqual(s.slotKeysFor({ seller: 's', date: 'd', startTime: 'x', endTime: '09:00' }), []);
});

test('cancelled bookings release their slot', () => {
  assert.equal(s.isActiveBookingStatus('confirmed'), true);
  assert.equal(s.isActiveBookingStatus('cancelled-by-buyer'), false);
  assert.equal(s.isActiveBookingStatus('cancelled-by-seller'), false);
  assert.equal(s.isActiveBookingStatus('payment-failed'), false);
});

test('generateSlotStarts expands windows', () => {
  const out = s.generateSlotStarts({ slotMinutes: 60, windows: [{ start: '09:00', end: '12:00' }] });
  assert.deepEqual(out.map((x) => x.start), ['09:00', '10:00', '11:00']);
  assert.equal(out[2].end, '12:00');
});

test('validateWindows rejects overlap, reversed and malformed windows', () => {
  assert.equal(s.validateWindows([{ start: '09:00', end: '12:00' }]).ok, true);
  assert.equal(s.validateWindows([{ start: '09:00', end: '12:00' }, { start: '11:00', end: '14:00' }]).ok, false);
  assert.equal(s.validateWindows([{ start: '12:00', end: '09:00' }]).ok, false);
  assert.equal(s.validateWindows([{ start: '9', end: '12:00' }]).ok, false);
  assert.equal(s.validateWindows([]).ok, false);
});

// =============================================================
// END OF FILE: backend/tests/slots.test.js
// =============================================================
