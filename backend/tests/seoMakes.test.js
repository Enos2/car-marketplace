// =============================================================
// FILE: backend/tests/seoMakes.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the make landing pages in the sitemap: the address part
//   (makeSlug), and that the sitemap lists one /cars/<make> page per make
//   that has a published listing, once each, and never an odd value.
//   Database calls are stand-ins.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const Vehicle = require('../src/models/Vehicle');
const SellerProfile = require('../src/models/SellerProfile');
const seo = require('../src/services/seoService');
const { sitemap, _resetCache } = require('../src/controllers/seoController');

test('makeSlug turns a make into a safe address part', () => {
  assert.equal(seo.makeSlug('Toyota'), 'toyota');
  assert.equal(seo.makeSlug('  Land Rover '), 'land-rover');
  assert.equal(seo.makeSlug('Mercedes-Benz'), 'mercedes-benz');
  assert.equal(seo.makeSlug('Alfa  Romeo'), 'alfa-romeo');
});

test('makeSlug refuses anything that is not a plain make name', () => {
  for (const bad of ['', null, undefined, '<script>', 'a/b', '../x', 'x'.repeat(41), '-lead', 'Toyota?x=1']) {
    assert.equal(seo.makeSlug(bad), '', String(bad));
  }
});

function run() {
  return new Promise((resolve, reject) => {
    const res = { set() { return this; }, send: resolve };
    sitemap({}, res, reject);
  });
}

test('the sitemap lists each make once and skips odd values', async () => {
  const saved = [Vehicle.find, Vehicle.distinct, SellerProfile.find];
  const chain = (rows) => { const c = { sort: () => c, limit: () => c, select: () => c, lean: async () => rows }; return c; };
  Vehicle.find = () => chain([]);
  Vehicle.distinct = async () => ['Toyota', 'toyota', 'Land Rover', '<b>x</b>', '', null, 'Mercedes-Benz'];
  SellerProfile.find = () => chain([]);
  _resetCache();
  try {
    const xml = await run();
    assert.equal((xml.match(/\/cars\/toyota</g) || []).length, 1);
    assert.match(xml, /\/cars\/land-rover</);
    assert.match(xml, /\/cars\/mercedes-benz</);
    assert.ok(!xml.includes('<b>'));
    assert.equal((xml.match(/\/cars\//g) || []).length, 3);
  } finally {
    [Vehicle.find, Vehicle.distinct, SellerProfile.find] = saved;
    _resetCache();
  }
});

// =============================================================
// END OF FILE: backend/tests/seoMakes.test.js
// PROJECT: Rotavo Motors
// =============================================================