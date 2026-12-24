// =============================================================
// FILE: backend/tests/outcomeNudges.test.js
// PROJECT: Rotavo Motors
// =============================================================
'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { needsNudge, sendOutcomeNudges, completedMessage, nudgeMessage } = require('../src/services/viewingOutcome');
const Notification = require('../src/models/Notification');
const prefs = require('../src/services/notificationPrefsService');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
// 2026-12-23 22:00 Nairobi = 19:00 UTC
const NOW = new Date('2026-12-23T19:00:00Z');
const v = (o = {}) => ({ _id: 'v' + Math.random(), seller: 'S1', bookingStatus: 'confirmed', date: '2026-12-23', startTime: '09:00', outcomeNudgedAt: null, ...o });

function fakeViewing(rows, { claimWins = true } = {}) {
  const calls = { find: null, updates: [] };
  return {
    calls,
    find(q) { calls.find = q; const c = { select() { return c; }, limit: async () => rows }; return c; },
    async updateOne(f, u) { calls.updates.push({ f, u }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
}

test('needsNudge: 12 hours to 7 days after the start, confirmed, once', () => {
  assert.equal(needsNudge(v(), NOW, 180), true);                       // started 13h ago
  assert.equal(needsNudge(v({ startTime: '12:00' }), NOW, 180), false); // only 10h ago
  assert.equal(needsNudge(v({ date: '2026-12-10' }), NOW, 180), false); // older than 7 days
  assert.equal(needsNudge(v({ outcomeNudgedAt: NOW }), NOW, 180), false);
  assert.equal(needsNudge(v({ bookingStatus: 'completed' }), NOW, 180), false);
  assert.equal(needsNudge(v({ bookingStatus: 'cancelled-by-buyer' }), NOW, 180), false);
  assert.equal(needsNudge(v({ date: 'x' }), NOW, 180), false);
});

test('sendOutcomeNudges claims atomically and tells only the seller', async () => {
  const M = fakeViewing([v({ _id: 'a' }), v({ _id: 'b', startTime: '12:00' })]);
  const sent = [];
  const out = await sendOutcomeNudges({ Viewing: M, notify: async (id, p) => sent.push([id, p]), now: NOW, offsetMinutes: 180 });
  assert.deepEqual(out, { examined: 2, sent: 1, skipped: 1, failed: 0 });
  assert.equal(sent[0][0], 'S1');
  assert.equal(sent[0][1].type, 'viewing.followup');
  assert.equal(sent[0][1].link, '/seller/viewings');
  assert.equal(M.calls.find.outcomeNudgedAt, null);
  assert.equal(M.calls.updates[0].f.outcomeNudgedAt, null);
  assert.equal(M.calls.updates[0].f.bookingStatus, 'confirmed');
  assert.deepEqual(M.calls.updates[0].u, { $set: { outcomeNudgedAt: NOW } });
});

test('lost claim or failing notify never blocks the others', async () => {
  const lost = [];
  const o1 = await sendOutcomeNudges({ Viewing: fakeViewing([v()], { claimWins: false }), notify: async () => lost.push(1), now: NOW });
  assert.equal(lost.length, 0);
  assert.equal(o1.skipped, 1);
  const ok = [];
  const o2 = await sendOutcomeNudges({
    Viewing: fakeViewing([v({ seller: 'BAD' }), v({ seller: 'OK' })]),
    notify: async (id) => { if (id === 'BAD') throw new Error('x'); ok.push(id); },
    now: NOW,
  });
  assert.deepEqual(ok, ['OK']);
  assert.equal(o2.failed, 1);
});

test('messages carry no names, contacts or booking details', () => {
  for (const m of [completedMessage(), nudgeMessage()]) {
    assert.equal(m.type, 'viewing.followup');
    assert.doesNotMatch(JSON.stringify(m), /@|\+254|VM-/);
  }
  assert.equal(completedMessage().link, '/viewings');
});

test('the new type is known, switchable and wired in', () => {
  assert.ok(Notification.TYPES.includes('viewing.followup'));
  assert.ok(prefs.MUTABLE_TYPES.includes('viewing.followup'));
  assert.match(read('src/models/Viewing.js'), /outcomeNudgedAt:\s*\{ type: Date, default: null \}/);
  assert.match(read('src/services/viewingSweep.js'), /sendOutcomeNudges\(\{ Viewing, notify/);
  const c = read('src/controllers/sellerViewingController.js');
  assert.match(c, /outcome === 'completed' && viewing\.buyer\) notify\(viewing\.buyer, completedMessage\(\)\)/);
  assert.doesNotMatch(c, /no-show'\)\s*notify/);
});

// =============================================================
// END OF FILE: backend/tests/outcomeNudges.test.js
// PROJECT: Rotavo Motors
// =============================================================