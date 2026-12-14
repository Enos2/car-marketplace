// =============================================================
// FILE: backend/tests/emailHeaders.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the "List-Unsubscribe" email header: a good https link gives
//   the header, anything that could inject a header or is not a web link
//   gives none, and the digest emails pass their link on. No database and
//   no network are used.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const { listUnsubscribeHeaders } = require('../src/services/emailService');
const { buildDigest } = require('../src/services/sellerDigest');
const { buildBuyerDigest } = require('../src/services/buyerDigest');

test('a normal https link gives the header, in angle brackets', () => {
  assert.deepEqual(
    listUnsubscribeHeaders('https://rotavo-motors.web.app/unsubscribe?t=abc.123.def'),
    { 'List-Unsubscribe': '<https://rotavo-motors.web.app/unsubscribe?t=abc.123.def>' }
  );
  assert.ok(listUnsubscribeHeaders('http://localhost:5173/unsubscribe?t=x'));
});

test('anything unsafe or not a web link gives no header', () => {
  for (const bad of [
    undefined, null, '', 'not a url', 'javascript:alert(1)', 'mailto:a@b.test', 'http://evil.test/x', 'ftp://x.test/y',
    'https://x.test/a b', 'https://x.test/a>\r\nBcc: spy@x.test', 'https://x.test/<script>', `https://x.test/${'a'.repeat(600)}`,
  ]) {
    assert.equal(listUnsubscribeHeaders(bad), undefined, String(bad).slice(0, 30));
  }
});

test('digest emails carry the link as their own field (and none when there is no link)', () => {
  const link = 'https://rotavo.test/unsubscribe?t=abc';
  const summary = { week: { enquiries: 1, offers: 0, sold: 0 }, attention: [], promotions: { running: 0 }, spend: {} };
  assert.equal(buildDigest({ summary, base: 'https://rotavo.test', unsubscribeUrl: link }).unsubscribeUrl, link);
  assert.equal(buildDigest({ summary, base: 'https://rotavo.test' }).unsubscribeUrl, undefined);
  const sold = [{ _id: 's', year: 2019, make: 'Subaru', model: 'Forester' }];
  assert.equal(buildBuyerDigest({ drops: [], sold, base: 'https://rotavo.test', unsubscribeUrl: link }).unsubscribeUrl, link);
  assert.equal(buildBuyerDigest({ drops: [], sold, base: 'https://rotavo.test' }).unsubscribeUrl, undefined);
});

// =============================================================
// END OF FILE: backend/tests/emailHeaders.test.js
// PROJECT: Rotavo Motors
// =============================================================