// =============================================================
// FILE: backend/tests/warningsDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   docs/WARNINGS.md must list every administrator warning code and every
//   seller attention code that the code can produce, and nothing else.
//   The codes are collected by feeding the pure rules large numbers, so a new
//   rule that is not written down here makes this test fail.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildWarnings } = require('../src/services/securityOverview');
const { buildAttention } = require('../src/services/sellerSummaryRules');

const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'WARNINGS.md'), 'utf8');
const [adminPart, sellerPart] = doc.split('## Seller dashboard and Monday email');

const codesIn = (text) => new Set([...text.matchAll(/^\|\s*`([\w]+)`\s*\|/gm)].map((m) => m[1]));

function adminCodes() {
  const big = 1000;
  return new Set(buildWarnings({
    failed24h: big, locked24h: big, mfaFailed24h: big, failed7d: big, lockedNow: big, reuseFamilies7d: big,
    emailChangeFailed24h: big, emailChanged24h: big, scamMessages24h: big, reportsWaiting: big, listingsWaiting: big,
    receiptsWaiting: big, refundsWaiting: big, verificationsWaiting: big, auctionsUnsettled: big, auctionsWaiting: big, paymentsReview: big, auctionsOverdue: big, offersOverdue: big, listingsOverdue: big, promotionsOverdue: big, silentJobs: ['viewing-sweep'], emailFailing: true, signups1h: big, listings1h: big, resetRequests1h: big, signupsRefused1h: big, mfaDisabled24h: big, mfaLocked24h: big, passwordChangeFailed24h: big, resetsCompleted24h: big, recordsViewed24h: big, adminExports24h: big, suspensions24h: big, removals24h: big,
    adminsWithoutMfa: [{ _id: 1, name: 'x' }], topIps: [{ ip: '1.2.3.4', count: big }],
  }).map((w) => w.code));
}

function sellerCodes() {
  const keys = [
    'refundsDue', 'pendingOffers', 'expiringOffers', 'dueFollowUps', 'newEnquiries', 'unreadMessages', 'viewingsToRecord',
    'staleReserved', 'unrepliedReviews', 'quietListings', 'fewPhotos', 'auctionsNoBids', 'auctionsPending', 'expiringListings', 'rejectedListings', 'draftListings',
    'endingPromotions',
  ];
  return new Set(buildAttention(Object.fromEntries(keys.map((k) => [k, 5]))).map((i) => i.code));
}

test('the administrator warnings in the code and in the document are the same', () => {
  const inCode = adminCodes();
  const inDoc = codesIn(adminPart);
  assert.deepEqual([...inCode].filter((c) => !inDoc.has(c)), [], 'missing from the document');
  assert.deepEqual([...inDoc].filter((c) => !inCode.has(c)), [], 'in the document but not in the code');
});

test('the seller attention items in the code and in the document are the same', () => {
  const inCode = sellerCodes();
  const inDoc = codesIn(sellerPart);
  assert.deepEqual([...inCode].filter((c) => !inDoc.has(c)), [], 'missing from the document');
  assert.deepEqual([...inDoc].filter((c) => !inCode.has(c)), [], 'in the document but not in the code');
});

test('the document says both lists show numbers only', () => {
  assert.match(doc, /numbers only/i);
});

// =============================================================
// END OF FILE: backend/tests/warningsDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================