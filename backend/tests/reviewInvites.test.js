// =============================================================
// FILE: backend/tests/reviewInvites.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "rate your seller" reminder: only completed viewings 3 to 14 days after the
//   outcome was recorded, once per viewing, skipped when the buyer already reviewed,
//   one reminder per buyer and seller, claimed atomically, no private details.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { sendReviewInvites, inviteMessage } = require('../src/services/reviewInvites');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const NOW = new Date('2026-12-24T10:00:00Z');
const DAY = 86400000;
const row = (o = {}) => ({ _id: 'v' + Math.random(), buyer: 'B1', seller: 'S1', ...o });

function fakeViewing(rows, { claimWins = true } = {}) {
  const calls = { find: null, updates: [] };
  return {
    calls,
    find(q) { calls.find = q; const c = { select() { return c; }, limit: async () => rows }; return c; },
    async updateOne(f, u) { calls.updates.push({ f, u }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
}
const fakeReview = (rows = []) => ({
  calls: [],
  find(q) { this.calls.push(q); return { select() { return this; }, lean: async () => rows }; },
});

test('the query selects completed viewings recorded 3 to 14 days ago and not yet reminded', async () => {
  const V = fakeViewing([]);
  const out = await sendReviewInvites({ Viewing: V, Review: fakeReview(), notify: async () => {}, now: NOW });
  assert.deepEqual(out, { examined: 0, sent: 0, skipped: 0, failed: 0 });
  const q = V.calls.find;
  assert.equal(q.bookingStatus, 'completed');
  assert.equal(q.reviewNudgedAt, null);
  assert.equal(q.outcomeRecordedAt.$lte.getTime(), NOW.getTime() - 3 * DAY);
  assert.equal(q.outcomeRecordedAt.$gte.getTime(), NOW.getTime() - 14 * DAY);
});

test('sends one reminder to the buyer, claimed atomically, with a link to the seller page', async () => {
  const V = fakeViewing([row({ _id: 'a' })]);
  const sent = [];
  const out = await sendReviewInvites({ Viewing: V, Review: fakeReview(), notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.deepEqual(out, { examined: 1, sent: 1, skipped: 0, failed: 0 });
  assert.equal(sent[0][0], 'B1');
  assert.equal(sent[0][1].type, 'viewing.followup');
  assert.equal(sent[0][1].link, '/sellers/S1');
  assert.deepEqual(V.calls.updates[0].f, { _id: 'a', bookingStatus: 'completed', reviewNudgedAt: null });
  assert.deepEqual(V.calls.updates[0].u, { $set: { reviewNudgedAt: NOW } });
});

test('a buyer who already reviewed that seller is not reminded, but the viewing is marked handled', async () => {
  const V = fakeViewing([row({ _id: 'a' })]);
  const sent = [];
  const out = await sendReviewInvites({ Viewing: V, Review: fakeReview([{ buyer: 'B1', seller: 'S1' }]), notify: async () => sent.push(1), now: NOW });
  assert.equal(sent.length, 0);
  assert.equal(out.skipped, 1);
  assert.equal(V.calls.updates.length, 1);
});

test('two viewings with the same seller give one reminder; another seller still gets one', async () => {
  const V = fakeViewing([row({ _id: 'a' }), row({ _id: 'b' }), row({ _id: 'c', seller: 'S2' })]);
  const sent = [];
  const out = await sendReviewInvites({ Viewing: V, Review: fakeReview(), notify: async (id, p) => sent.push(p.link), now: NOW });
  assert.deepEqual(sent, ['/sellers/S1', '/sellers/S2']);
  assert.deepEqual(out, { examined: 3, sent: 2, skipped: 1, failed: 0 });
});

test('a lost claim sends nothing; a failing notify never blocks the others', async () => {
  const lost = [];
  const o1 = await sendReviewInvites({ Viewing: fakeViewing([row()], { claimWins: false }), Review: fakeReview(), notify: async () => lost.push(1), now: NOW });
  assert.equal(lost.length, 0);
  assert.equal(o1.skipped, 1);
  const ok = [];
  const o2 = await sendReviewInvites({
    Viewing: fakeViewing([row({ buyer: 'B1' }), row({ buyer: 'B2' })]),
    Review: fakeReview(),
    notify: async (id) => { if (id === 'B1') throw new Error('boom'); ok.push(id); },
    now: NOW,
  });
  assert.deepEqual(ok, ['B2']);
  assert.deepEqual(o2, { examined: 2, sent: 1, skipped: 0, failed: 1 });
});

test('the text carries no names, amounts or contact details', () => {
  const m = inviteMessage('S1');
  assert.doesNotMatch(`${m.title} ${m.body}`, /@|\d{5}|KES|\$/);
});

test('wiring: model fields, outcome time, and the sweep', () => {
  assert.match(read('src/models/Viewing.js'), /outcomeRecordedAt:\s*\{ type: Date, default: null \}/);
  assert.match(read('src/models/Viewing.js'), /reviewNudgedAt:\s*\{ type: Date, default: null \}/);
  assert.match(read('src/controllers/sellerViewingController.js'), /\$set: \{ bookingStatus: outcome, outcomeRecordedAt: new Date\(\) \}/);
  assert.match(read('src/services/viewingSweep.js'), /sendReviewInvites\(\{ Viewing, Review, notify, now \}\)/);
});

// =============================================================
// END OF FILE: backend/tests/reviewInvites.test.js
// PROJECT: Rotavo Motors
// =============================================================