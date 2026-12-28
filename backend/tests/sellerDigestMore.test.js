// =============================================================
// FILE: backend/tests/sellerDigestMore.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The Monday seller email lists the 6 most urgent "needs your attention"
//   lines. When a seller has more, a last line says how many more are waiting
//   on the dashboard, so nothing is silently left out. With 6 or fewer lines
//   nothing is added. Counts only.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDigest } = require('../src/services/sellerDigest');

const item = (n) => ({ code: `c${n}`, severity: 'low', count: 1, text: `Item number ${n}`, link: '/seller' });
const summary = (n) => ({
  week: { enquiries: 0, offers: 0, sold: 0 },
  attention: Array.from({ length: n }, (_, i) => item(i + 1)),
  promotions: {},
  spend: {},
});

test('6 or fewer lines: all listed, nothing added', () => {
  for (const n of [1, 5, 6]) {
    const m = buildDigest({ summary: summary(n), base: 'https://rotavo.test' });
    const lines = m.paragraphs.filter((p) => p.startsWith('- '));
    assert.equal(lines.length, n);
    assert.ok(!m.paragraphs.some((p) => /more on your dashboard/.test(p)));
  }
});

test('more than 6 lines: the first 6 are listed and the rest are counted', () => {
  const m = buildDigest({ summary: summary(9), base: 'https://rotavo.test' });
  const lines = m.paragraphs.filter((p) => p.startsWith('- '));
  assert.equal(lines.length, 7);
  assert.equal(lines[5], '- Item number 6');
  assert.equal(lines[6], '- And 3 more on your dashboard.');
  assert.ok(!m.paragraphs.some((p) => /Item number 7/.test(p)));
});

test('the subject still counts every item', () => {
  const m = buildDigest({ summary: summary(9), base: 'https://rotavo.test' });
  assert.match(m.subject, /9/);
});

// =============================================================
// END OF FILE: backend/tests/sellerDigestMore.test.js
// PROJECT: Rotavo Motors
// =============================================================