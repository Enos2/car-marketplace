// =============================================================
// FILE: backend/tests/unreadMessagesAttention.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller dashboard (and Monday email) flags conversations where a buyer's
//   message has been unread for over 24 hours. Counts only, limited to this seller,
//   the old call without a Message model still works.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const now = new Date('2026-12-24T07:00:00Z');

function world({ inquiries = [{ _id: 'i1' }, { _id: 'i2' }], convos = ['i1'] } = {}) {
  const zero = async () => 0;
  const calls = { inquiryFind: null, distinct: null };
  return {
    calls,
    Offer: { countDocuments: zero },
    Inquiry: {
      countDocuments: zero,
      find: (f) => { calls.inquiryFind = f; return { select() { return this; }, limit() { return this; }, lean: async () => inquiries }; },
    },
    Vehicle: { countDocuments: zero, find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }) },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    Message: { distinct: async (field, f) => { calls.distinct = { field, f }; return convos; } },
  };
}

test('rule: medium severity, wording, link, sits after new enquiries', () => {
  const one = rules.buildAttention({ unreadMessages: 1 })[0];
  assert.equal(one.code, 'unread_messages');
  assert.equal(one.severity, 'medium');
  assert.equal(one.text, '1 conversation has buyer messages you have not read for over a day');
  assert.equal(one.link, '/seller/inquiries');
  assert.match(rules.buildAttention({ unreadMessages: 3 })[0].text, /^3 conversations have /);
  assert.deepEqual(rules.buildAttention({ unreadMessages: 0 }), []);
  const codes = rules.buildAttention({ newEnquiries: 1, unreadMessages: 1, viewingsToRecord: 1 }).map((i) => i.code);
  assert.deepEqual(codes, ['new_enquiries', 'unread_messages', 'record_viewings']);
});

test('service: counts conversations of this seller with buyer messages unread for over 24 hours', async () => {
  const w = world();
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.equal(out.attention.find((i) => i.code === 'unread_messages').count, 1);
  assert.equal(w.calls.inquiryFind.seller, 's1');
  const { field, f } = w.calls.distinct;
  assert.equal(field, 'inquiry');
  assert.deepEqual(f.inquiry, { $in: ['i1', 'i2'] });
  assert.equal(f.senderRole, 'buyer');
  assert.equal(f.readAt, null);
  assert.equal(f.createdAt.$lte.getTime(), now.getTime() - 86400000);
  assert.equal(f.createdAt.$gte.getTime(), now.getTime() - 30 * 86400000);
});

test('service: a seller with no enquiries does no message query', async () => {
  const w = world({ inquiries: [] });
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.equal(w.calls.distinct, null);
  assert.ok(!out.attention.some((i) => i.code === 'unread_messages'));
});

test('service: without a Message model nothing changes', async () => {
  const w = world();
  delete w.Message;
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.ok(!out.attention.some((i) => i.code === 'unread_messages'));
});

test('the summary text never carries message content or names', async () => {
  const w = world();
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.doesNotMatch(JSON.stringify(out), /body|name|@/);
});

test('controller, digest and cron pass the Message model', () => {
  assert.match(read('src/controllers/sellerSummaryController.js'), /Viewing, Review, Message, sellerId: req\.userId/);
  assert.match(read('src/services/sellerDigest.js'), /Review, Message, sellerId: s\._id/);
  assert.match(read('src/jobs/sellerDigestCron.js'), /Viewing, Review, Message,/);
});

// =============================================================
// END OF FILE: backend/tests/unreadMessagesAttention.test.js
// PROJECT: Rotavo Motors
// =============================================================