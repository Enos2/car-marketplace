// =============================================================
// FILE: backend/tests/insightPrivacy.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The seller's listing performance and "why is my car ranked here"
//   answers are built from the whole listing record, including the
//   internal fraud flags. This checks that nothing from the flags (risk
//   score, level, reasons, duplicate-photo marker), the photo
//   fingerprints or the full VIN can appear in what a seller is shown.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const perf = require('../src/services/listingPerformance');
const rankingInsight = require('../src/services/rankingInsight');

const DAY = 24 * 60 * 60 * 1000;

function listing() {
  return {
    _id: 'v1', seller: 's1', status: 'published', year: 2018, make: 'Toyota', model: 'Corolla',
    stats: { views: 10, favorites: 1, enquiries: 1 },
    publishedAt: new Date(Date.now() - 5 * DAY), createdAt: new Date(Date.now() - 6 * DAY),
    expiresAt: new Date(Date.now() + 20 * DAY),
    images: [{ url: '/a', sha256: 'SHAFINGER', phash: 'PHASHFINGER', storageKey: 'STORAGEKEY' }],
    description: 'x'.repeat(50), vin: '1HGCM82633A004352', features: [], location: {}, featured: false, rankScore: 40,
    flags: {
      riskScore: 9191, riskLevel: 'severe', duplicateImage: true,
      riskReasons: [{ code: 'RISKCODEX', message: 'RISKMESSAGEX', points: 30 }],
    },
  };
}

const FORBIDDEN = ['9191', 'severe', 'RISKCODEX', 'RISKMESSAGEX', 'riskScore', 'duplicate', 'SHAFINGER', 'PHASHFINGER', 'STORAGEKEY', '1HGCM82633A004352'];

test('listing performance: no fraud flags, fingerprints or full VIN', () => {
  const text = JSON.stringify(perf.build({ vehicle: listing(), favorites: 1, enquiries: 1, offers: 0 }));
  for (const bad of FORBIDDEN) assert.equal(text.includes(bad), false, bad);
});

test('ranking insight: no fraud flags, fingerprints or full VIN', () => {
  const text = JSON.stringify(rankingInsight.buildRanking({ vehicle: listing(), sellerVerified: false, ahead: 3, total: 10 }));
  for (const bad of FORBIDDEN) assert.equal(text.includes(bad), false, bad);
});

// =============================================================
// END OF FILE: backend/tests/insightPrivacy.test.js
// PROJECT: Rotavo Motors
// =============================================================