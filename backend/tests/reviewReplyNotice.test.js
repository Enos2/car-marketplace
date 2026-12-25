// =============================================================
// FILE: backend/tests/reviewReplyNotice.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Reviews and the seller: (1) a review without a reply shows up on the
//   seller's dashboard list (and in the Monday email), and (2) the buyer is told
//   when the seller replies, once only (checked in the source, because the
//   notification call is fire-and-forget).
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const rules = require('../src/services/sellerSummaryRules');
const { buildSummary } = require('../src/services/sellerSummaryService');
const Review = require('../src/models/Review');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const now = new Date('2026-12-24T07:00:00Z');

function world(count) {
  const calls = [];
  const zero = async () => 0;
  return {
    calls,
    Offer: { countDocuments: zero },
    Inquiry: { countDocuments: zero },
    Vehicle: { countDocuments: zero, find: () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] }) },
    Payment: { countDocuments: zero, find: () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }) },
    Review: { countDocuments: async (f) => { calls.push(f); return count; } },
  };
}

test('rule: low severity, plural wording, link to the reviews page', () => {
  const one = rules.buildAttention({ unrepliedReviews: 1 })[0];
  assert.equal(one.code, 'unreplied_reviews');
  assert.equal(one.severity, 'low');
  assert.equal(one.text, '1 review is waiting for your reply');
  assert.equal(one.link, '/seller/reviews');
  assert.equal(rules.buildAttention({ unrepliedReviews: 4 })[0].text, '4 reviews are waiting for your reply');
  assert.deepEqual(rules.buildAttention({ unrepliedReviews: 0 }), []);
});

test('rule: sits above drafts', () => {
  assert.deepEqual(rules.buildAttention({ draftListings: 1, unrepliedReviews: 1 }).map((i) => i.code), ['unreplied_reviews', 'drafts']);
});

test('service: counts this seller\'s published, unanswered reviews from the last 30 days', async () => {
  const w = world(2);
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.equal(out.attention.find((i) => i.code === 'unreplied_reviews').count, 2);
  const f = w.calls[0];
  assert.equal(f.seller, 's1');
  assert.equal(f.status, 'published');
  assert.equal(f.repliedAt, null);
  assert.equal(f.createdAt.$gte.getTime(), now.getTime() - 30 * 86400000);
});

test('service: without a Review model nothing changes', async () => {
  const w = world(5);
  delete w.Review;
  const out = await buildSummary({ ...w, sellerId: 's1', now });
  assert.ok(!out.attention.some((i) => i.code === 'unreplied_reviews'));
});

test('controllers and the digest pass the Review model', () => {
  assert.match(read('src/controllers/sellerSummaryController.js'), /Payment, Viewing, Review(, Message)?, sellerId: req\.userId/);
  assert.match(read('src/services/sellerDigest.js'), /Payment, Viewing, Review(, Message)?, sellerId: s\._id/);
  assert.match(read('src/jobs/sellerDigestCron.js'), /Payment, Viewing, Review,/);
});

// ---- the buyer is told about the first reply only ----------------------
const { replyToReview } = require('../src/controllers/reviewController');

function runReply(review) {
  const orig = Review.findOne;
  Review.findOne = async () => review;
  return new Promise((resolve) => {
    const res = { json: (b) => resolve({ body: b }) };
    replyToReview({ params: { id: 'r1' }, userId: 'S1', body: { reply: 'Thank you for visiting.' } }, res, (err) => resolve({ err }));
  }).finally(() => { Review.findOne = orig; });
}

function fakeReview(over = {}) {
  return { _id: 'r1', seller: 'S1', buyer: 'B1', sellerReply: '', repliedAt: null, save: async function save() { this.saved = true; }, ...over };
}

test('a reply is saved and returned', async () => {
  const r = fakeReview();
  const out = await runReply(r);
  assert.ok(out.body, JSON.stringify(out.err));
  assert.equal(r.saved, true);
  assert.equal(r.sellerReply, 'Thank you for visiting.');
  assert.ok(r.repliedAt instanceof Date);
});

test('source: only the first reply notifies', () => {
  const c = read('src/controllers/reviewController.js');
  assert.match(c, /const firstReply = !review\.repliedAt;/);
  assert.match(c, /if \(firstReply && review\.buyer\) \{/);
  assert.match(c, /link: `\/sellers\/\$\{review\.seller\}`/);
});

// =============================================================
// END OF FILE: backend/tests/reviewReplyNotice.test.js
// PROJECT: Rotavo Motors
// =============================================================