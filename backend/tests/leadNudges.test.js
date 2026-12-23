// =============================================================
// FILE: backend/tests/leadNudges.test.js
// PROJECT: Rotavo Motors
// =============================================================
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { groupBySeller, unansweredMessage, followUpMessage, nudgeUnanswered, nudgeFollowUps, sendLeadNudges } = require('../src/services/leadNudges');

const NOW = new Date('2026-12-23T10:00:00Z');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function fakeInquiry(rows, { claimWins = true } = {}) {
  const calls = { finds: [], updates: [] };
  return {
    calls,
    find(q) {
      calls.finds.push(q);
      const chain = { select() { return chain; }, limit() { return chain; }, lean: async () => rows };
      return chain;
    },
    async updateOne(filter, upd) { calls.updates.push({ filter, upd }); return { modifiedCount: claimWins ? 1 : 0 }; },
  };
}

test('groupBySeller counts per seller', () => {
  const m = groupBySeller([{ seller: 'A' }, { seller: 'A' }, { seller: 'B' }]);
  assert.equal(m.get('A'), 2);
  assert.equal(m.get('B'), 1);
});

test('messages count, link to the inbox and reveal nothing private', () => {
  assert.match(unansweredMessage(3).body, /^3 enquiries/);
  assert.match(unansweredMessage(1).body, /^An enquiry/);
  assert.match(followUpMessage(2).body, /^2 follow-ups/);
  assert.equal(unansweredMessage(1).link, '/seller/inquiries');
});

test('unanswered: query window and claim guard', async () => {
  const M = fakeInquiry([{ _id: 'i1', seller: 'S' }]);
  await nudgeUnanswered({ Inquiry: M, notify: async () => {}, now: NOW });
  const q = M.calls.finds[0];
  assert.equal(q.status, 'new');
  assert.equal(q.firstRespondedAt, null);
  assert.equal(q.nudgedAt, null);
  assert.equal(q.createdAt.$lte.getTime(), NOW.getTime() - 24 * 3600000);
  assert.equal(q.createdAt.$gte.getTime(), NOW.getTime() - 7 * 86400000);
  const u = M.calls.updates[0];
  assert.equal(u.filter.nudgedAt, null);
  assert.equal(u.filter.status, 'new');
  assert.deepEqual(u.upd, { $set: { nudgedAt: NOW } });
});

test('unanswered: one grouped notification per seller', async () => {
  const M = fakeInquiry([{ _id: 1, seller: 'A' }, { _id: 2, seller: 'A' }, { _id: 3, seller: 'B' }]);
  const sent = [];
  const out = await nudgeUnanswered({ Inquiry: M, notify: async (id, p) => sent.push([id, p]), now: NOW });
  assert.equal(sent.length, 2);
  assert.equal(out.nudged, 3);
  assert.equal(out.sellers, 2);
  assert.match(sent.find((s) => s[0] === 'A')[1].body, /^2 enquiries/);
  assert.equal(sent[0][1].type, 'enquiry.new');
});

test('lost claims are not notified', async () => {
  const sent = [];
  const out = await nudgeUnanswered({ Inquiry: fakeInquiry([{ _id: 1, seller: 'A' }], { claimWins: false }), notify: async () => sent.push(1), now: NOW });
  assert.equal(sent.length, 0);
  assert.equal(out.skipped, 1);
});

test('follow-ups: window, claim keeps the date we read, closed excluded', async () => {
  const due = new Date(NOW.getTime() - 3600000);
  const M = fakeInquiry([{ _id: 'f1', seller: 'S', followUpAt: due }]);
  const sent = [];
  const out = await nudgeFollowUps({ Inquiry: M, notify: async (id, p) => sent.push([id, p]), now: NOW });
  const q = M.calls.finds[0];
  assert.deepEqual(q.status, { $ne: 'closed' });
  assert.equal(q.followUpNotifiedAt, null);
  assert.equal(q.followUpAt.$lte.getTime(), NOW.getTime());
  assert.equal(q.followUpAt.$gte.getTime(), NOW.getTime() - 14 * 86400000);
  assert.equal(M.calls.updates[0].filter.followUpAt, due);
  assert.deepEqual(M.calls.updates[0].upd, { $set: { followUpNotifiedAt: NOW } });
  assert.equal(out.sellers, 1);
  assert.match(sent[0][1].body, /follow-up/);
});

test('a notify failure for one seller does not stop the other', async () => {
  const M = fakeInquiry([{ _id: 1, seller: 'BAD' }, { _id: 2, seller: 'OK' }]);
  const sent = [];
  const out = await nudgeUnanswered({ Inquiry: M, notify: async (id) => { if (id === 'BAD') throw new Error('x'); sent.push(id); }, now: NOW });
  assert.deepEqual(sent, ['OK']);
  assert.equal(out.failed, 1);
});

test('sendLeadNudges runs both kinds', async () => {
  const out = await sendLeadNudges({ Inquiry: fakeInquiry([]), notify: async () => {}, now: NOW });
  assert.ok(out.unanswered && out.followUps);
});

test('wiring: model fields and follow-up date changes clear the flag', () => {
  const m = read('src/models/Inquiry.js');
  assert.match(m, /nudgedAt:\s*\{ type: Date, default: null \}/);
  assert.match(m, /followUpNotifiedAt:\s*\{ type: Date, default: null \}/);
  const s = read('src/services/leadService.js');
  assert.equal((s.match(/lead\.followUpNotifiedAt = null/g) || []).length, 2);
});

// =============================================================
// END OF FILE: backend/tests/leadNudges.test.js
// PROJECT: Rotavo Motors
// =============================================================