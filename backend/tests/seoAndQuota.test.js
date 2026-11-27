// =============================================================
// FILE: backend/tests/seoAndQuota.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for the sitemap/robots/JSON-LD helpers and the per-user
//   photo storage limit. Also checks the public SEO routes on the real
//   app for input that is rejected before any database access.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const seo = require('../src/services/seoService');
const q = require('../src/services/storageQuotaService');
const app = require('../src/app');

test('escapeXml: escapes the five XML characters', () => {
  assert.equal(seo.escapeXml(`a&b<c>"d"'e'`), 'a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');
  assert.equal(seo.escapeXml(null), '');
});

test('buildSitemap: valid urlset, escaped, trailing slash handled, bad dates skipped', () => {
  const xml = seo.buildSitemap(
    [
      { path: '/', priority: 1, changefreq: 'daily' },
      { path: 'vehicles/1&2', lastmod: '2026-11-01T00:00:00Z' },
      { path: '/x', lastmod: 'garbage', priority: 5 },
    ],
    'https://rotavo-motors.web.app/'
  );
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<loc>https:\/\/rotavo-motors\.web\.app\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/rotavo-motors\.web\.app\/vehicles\/1&amp;2<\/loc>/);
  assert.match(xml, /<lastmod>2026-11-01T00:00:00\.000Z<\/lastmod>/);
  assert.equal((xml.match(/<lastmod>/g) || []).length, 1);
  assert.match(xml, /<priority>1\.0<\/priority>/); // clamped from 5
  assert.equal(seo.buildSitemap(undefined, 'https://x.test').includes('<url>'), false);
});

test('buildRobotsTxt: hides private areas and names the sitemap', () => {
  const t = seo.buildRobotsTxt('https://x.test/sitemap.xml');
  for (const line of ['Disallow: /admin', 'Disallow: /dashboard', 'Disallow: /api/', 'Sitemap: https://x.test/sitemap.xml']) {
    assert.ok(t.includes(line), line);
  }
});

test('safeJsonLd: "</script>" in data cannot break out of the script tag', () => {
  const out = seo.safeJsonLd({ name: '</script><script>alert(1)</script>' });
  assert.ok(!out.includes('<'));
  assert.equal(JSON.parse(out).name, '</script><script>alert(1)</script>');
});

const LISTING = {
  _id: '507f1f77bcf86cd799439011', make: 'Toyota', model: 'Prado', trim: 'TX', year: 2016,
  priceAmount: 4500000, priceCurrency: 'KES', mileage: 98000, mileageUnit: 'km', condition: 'used',
  bodyType: 'suv', fuelType: 'diesel', transmission: 'automatic',
  location: { city: 'Nairobi', county: 'Nairobi' }, description: 'Clean   car.\nOne owner.',
  images: [{ url: 'https://cdn.test/a.webp' }, { url: 'javascript:alert(1)' }, { url: '/relative.webp' }],
};

test('vehicleSeo: title, canonical, JSON-LD offer and only safe absolute image URLs', () => {
  const r = seo.vehicleSeo(LISTING, 'https://rotavo-motors.web.app');
  assert.equal(r.canonical, 'https://rotavo-motors.web.app/vehicles/507f1f77bcf86cd799439011');
  assert.match(r.title, /^2016 Toyota Prado TX for sale in Nairobi, Nairobi \| Rotavo Motors$/);
  assert.ok(r.title.length <= 70 && r.description.length <= 160);
  assert.equal(r.jsonLd['@type'], 'Car');
  assert.equal(r.jsonLd.offers.price, 4500000);
  assert.equal(r.jsonLd.offers.priceCurrency, 'KES');
  assert.equal(r.jsonLd.mileageFromOdometer.unitCode, 'KMT');
  assert.deepEqual(r.jsonLd.image, ['https://cdn.test/a.webp']);
  assert.equal(r.image, 'https://cdn.test/a.webp');
});

test('vehicleSeo: leaks no private fields even if the input has them', () => {
  const r = seo.vehicleSeo({ ...LISTING, seller: 'abc', flags: { riskScore: 90 }, images: [{ url: 'https://cdn.test/a.webp', storageKey: 'secret/key', sha256: 'h' }] }, 'https://x.test');
  const text = JSON.stringify(r);
  for (const bad of ['secret/key', 'riskScore', '"seller"', '"sha256"']) assert.ok(!text.includes(bad), bad);
});

test('checkQuota: under, exactly at, and over the limit', () => {
  const MB = q.MB;
  assert.equal(q.checkQuota({ usedBytes: 100 * MB, incomingBytes: 10 * MB, limitMb: 500 }).allowed, true);
  assert.equal(q.checkQuota({ usedBytes: 490 * MB, incomingBytes: 10 * MB, limitMb: 500 }).allowed, true);
  const over = q.checkQuota({ usedBytes: 490 * MB, incomingBytes: 10 * MB + 1, limitMb: 500 });
  assert.equal(over.allowed, false);
  assert.equal(over.remainingBytes, 10 * MB);
});

test('checkQuota: admins and a limit of 0 are unlimited; junk numbers are safe', () => {
  assert.equal(q.checkQuota({ usedBytes: 1e12, incomingBytes: 1e12, limitMb: 500, role: 'admin' }).allowed, true);
  assert.equal(q.checkQuota({ usedBytes: 1e12, incomingBytes: 1e12, limitMb: 0 }).allowed, true);
  assert.equal(q.checkQuota({ usedBytes: NaN, incomingBytes: -5, limitMb: 5 }).allowed, true);
});

test('assertWithinQuota: throws 413 with a code and numbers the client can show', () => {
  assert.throws(
    () => q.assertWithinQuota({ usedBytes: 5 * q.MB, incomingBytes: 1, limitMb: 5 }),
    (e) => e.status === 413 && e.code === 'STORAGE_QUOTA_EXCEEDED' && e.details.remainingBytes === 0
  );
});

test('sumSizes: adds sizeBytes and ignores bad entries', () => {
  assert.equal(q.sumSizes([{ sizeBytes: 5 }, { sizeBytes: 7 }, {}, null, { sizeBytes: 'x' }]), 12);
  assert.equal(q.sumSizes(undefined), 0);
});

function get(path) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      http.get({ port: server.address().port, path }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => { server.close(); resolve({ status: res.statusCode, headers: res.headers, body }); });
      }).on('error', (e) => { server.close(); reject(e); });
    });
  });
}

test('GET /api/seo/robots.txt: plain text, public, no database needed', async () => {
  const r = await get('/api/seo/robots.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/plain/);
  assert.match(r.body, /Sitemap: https?:\/\/.+\/sitemap\.xml/);
});

test('GET /api/seo/vehicles/:id: a malformed id is a 400, not a database error', async () => {
  const r = await get('/api/seo/vehicles/not-an-id');
  assert.equal(r.status, 400);
});

// =============================================================
// END OF FILE: backend/tests/seoAndQuota.test.js
// =============================================================
