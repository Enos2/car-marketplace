// =============================================================
// FILE: backend/tests/importSlugRedis.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests for three features, without a database or Redis server:
//     - dealer CSV import (parsing, cleaning, row errors)
//     - dealer storefront addresses (slugs)
//     - shared rate-limit store selection
//   plus the routes on the real app.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const csv = require('../src/services/csvImportService');
const slugs = require('../src/services/slugService');
const store = require('../src/middleware/rateLimitStore');
const Vehicle = require('../src/models/Vehicle');
const app = require('../src/app');

const ENUMS = {
  condition: Vehicle.CONDITION,
  bodyType: Vehicle.schema.path('bodyType').enumValues,
  fuelType: Vehicle.schema.path('fuelType').enumValues,
  transmission: Vehicle.schema.path('transmission').enumValues,
};

// ---------- CSV ---------------------------------------------------------

test('parseCsv: quotes, escaped quotes, commas and newlines inside cells, CRLF and BOM', () => {
  const text = '﻿a,b,c\r\n1,"x, y","say ""hi"""\r\n"multi\nline",2,3\r\n\r\n';
  assert.deepEqual(csv.parseCsv(text), [['a', 'b', 'c'], ['1', 'x, y', 'say "hi"'], ['multi\nline', '2', '3']]);
  assert.deepEqual(csv.parseCsv(''), []);
});

const HEADER = 'Make,Model,Year,Price,Mileage,Currency,Body Type,Fuel,Transmission,County,City,Features,Negotiable,Description';

test('buildRows: tidies values, maps synonyms, builds location and features', () => {
  const text = `${HEADER}\nToyota,Prado,2016,"KES 4,500,000","98,000 km",,Pick-up,Gasoline,Auto,Nairobi,Westlands,Sunroof; Leather|ABS,Yes,Clean car`;
  const { fatal, rows } = csv.buildRows(text, { enums: ENUMS });
  assert.equal(fatal, null);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].errors, []);
  assert.equal(rows[0].line, 2);
  const d = rows[0].data;
  assert.equal(d.priceAmount, 4500000);
  assert.equal(d.mileage, 98000);
  assert.equal(d.priceCurrency, 'KES');
  assert.equal(d.bodyType, 'pickup');
  assert.equal(d.fuelType, 'petrol');
  assert.equal(d.transmission, 'automatic');
  assert.deepEqual(d.features, ['Sunroof', 'Leather', 'ABS']);
  assert.equal(d.negotiable, true);
  assert.deepEqual(d.location, { country: 'Kenya', county: 'Nairobi', city: 'Westlands' });
});

test('buildRows: header aliases and column order do not matter', () => {
  const { rows } = csv.buildRows('brand,YOM,asking price,odometer,model\nMazda,2018,1200000,50000,Demio', { enums: ENUMS });
  assert.deepEqual(rows[0].errors, []);
  assert.equal(rows[0].data.make, 'Mazda');
  assert.equal(rows[0].data.year, 2018);
});

test('buildRows: row problems are reported per line, the good rows still come through', () => {
  const text = `${HEADER}\nToyota,Axio,2015,900000,80000,,,,,,,,,\n,Vitz,abc,-5,x,EUR,spaceship,,,,,,,\nHonda,Fit,2014,700000,90000,,,,,,,,,`;
  const { rows } = csv.buildRows(text, { enums: ENUMS });
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0].errors, []);
  assert.deepEqual(rows[2].errors, []);
  const bad = rows[1];
  assert.equal(bad.line, 3);
  for (const part of ['make is required', 'year must be', 'price must be', 'mileage must be', 'currency must be', 'bodyType']) {
    assert.ok(bad.errors.some((e) => e.includes(part)), part);
  }
});

test('buildRows: duplicate rows are warned about, not rejected', () => {
  const row = 'Toyota,Axio,2015,900000,80000';
  const { rows } = csv.buildRows(`make,model,year,price,mileage\n${row}\n${row}`, { enums: ENUMS });
  assert.deepEqual(rows[0].warnings, []);
  assert.match(rows[1].warnings[0], /duplicate of line 2/);
});

test('buildRows: missing columns, empty files and too many rows stop the import', () => {
  assert.match(csv.buildRows('make,model\nA,B').fatal, /Missing column.*year.*price.*mileage/);
  assert.match(csv.buildRows('make,model,year,price,mileage').fatal, /header row and at least one/);
  assert.match(csv.buildRows('').fatal, /header row/);
  const many = `make,model,year,price,mileage\n${Array.from({ length: 101 }, (_, i) => `A,B${i},2015,1,1`).join('\n')}`;
  assert.match(csv.buildRows(many).fatal, /at most 100/);
});

test('buildRows: control characters and formula-style cells are kept as plain text, never executed', () => {
  const { rows } = csv.buildRows('make,model,year,price,mileage,description\nToyota,Axio\u0000,2015,1,1,=HYPERLINK("http://x")', { enums: ENUMS });
  assert.equal(rows[0].data.model, 'Axio');
  assert.equal(typeof rows[0].data.description, 'string');
});

test('rows pass the real Vehicle model validation when complete', () => {
  const { rows } = csv.buildRows(`${HEADER}\nToyota,Prado,2016,4500000,98000,KES,suv,diesel,automatic,Nairobi,Westlands,,,`, { enums: ENUMS });
  const doc = new Vehicle({ ...rows[0].data, seller: '507f1f77bcf86cd799439011', status: 'draft' });
  const v = doc.validateSync();
  assert.equal(v, undefined, v && JSON.stringify(Object.keys(v.errors)));
});

// ---------- slugs -------------------------------------------------------

test('slugify: lower case, accents removed, & becomes "and", no stray hyphens', () => {
  assert.equal(slugs.slugify('Kamau Motors Ltd.'), 'kamau-motors-ltd');
  assert.equal(slugs.slugify('  Café & Cars!! '), 'cafe-and-cars');
  assert.equal(slugs.slugify('---x---'), 'x');
  assert.equal(slugs.slugify('a'.repeat(80)).length, 40);
});

test('validateSlug: accepts good addresses, explains bad ones', () => {
  assert.equal(slugs.validateSlug(' Kamau-Motors '), 'kamau-motors');
  for (const bad of ['ab', 'a'.repeat(41), 'has space', 'double--hyphen', '-lead', 'trail-', 'under_score', '../etc', undefined, 5, null]) {
    assert.throws(() => slugs.validateSlug(bad), (e) => e.status === 400, String(bad));
  }
});

test('validateSlug: reserved and look-alike official words are refused', () => {
  for (const w of ['admin', 'support', 'rotavo', 'api', 'dealers', 'login']) {
    assert.throws(() => slugs.validateSlug(w), (e) => e.status === 400 && /reserved/.test(e.message), w);
  }
});

test('suggestSlug: a valid slug from a name, or empty when none is possible', () => {
  assert.equal(slugs.suggestSlug('Kamau Motors'), 'kamau-motors');
  assert.equal(slugs.suggestSlug('Admin'), '');
  assert.equal(slugs.suggestSlug('!!'), '');
  assert.equal(slugs.suggestSlug(''), '');
});

// ---------- rate-limit store ---------------------------------------------

test('makeStore: no REDIS_URL means in-memory counting (undefined store)', () => {
  assert.equal(store.makeStore('auth', { url: '' }), undefined);
  assert.equal(store.makeStore('auth', { url: undefined, requireFn: () => { throw new Error('should not load'); } }), undefined);
});

test('makeStore: with a URL it builds a prefixed Redis store from the optional packages', () => {
  store._reset();
  const made = [];
  class FakeRedis { constructor(url) { made.push(url); } on() {} call() {} }
  class FakeStore { constructor(o) { this.o = o; } }
  const requireFn = (n) => (n === 'ioredis' ? FakeRedis : { RedisStore: FakeStore });
  const a = store.makeStore('auth', { url: 'redis://x:6379', requireFn });
  const b = store.makeStore('bid', { url: 'redis://x:6379', requireFn });
  assert.equal(a.o.prefix, 'rotavo:rl:auth:');
  assert.equal(b.o.prefix, 'rotavo:rl:bid:');
  assert.equal(made.length, 1); // one shared connection
  assert.equal(typeof a.o.sendCommand, 'function');
  store._reset();
});

test('makeStore: a URL without the packages fails loudly at start-up, not silently', () => {
  store._reset();
  assert.throws(
    () => store.makeStore('auth', { url: 'redis://x', requireFn: () => { throw new Error('nope'); } }),
    /npm install ioredis rate-limit-redis/
  );
  store._reset();
});

// ---------- routes ------------------------------------------------------

function call(method, path) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const req = http.request({ port: server.address().port, path, method }, (res) => {
        res.resume();
        res.on('end', () => { server.close(); resolve(res.statusCode); });
      });
      req.on('error', (e) => { server.close(); reject(e); });
      req.end();
    });
  });
}

test('routes: import and slug need a seller sign-in; bad public addresses are 404 without touching the database', async () => {
  assert.ok([401, 403].includes(await call('POST', '/api/vehicles/import')));
  assert.equal(await call('GET', '/api/sellers/me/slug'), 401);
  assert.ok([401, 403].includes(await call('PUT', '/api/sellers/me/slug')));
  assert.equal(await call('GET', '/api/sellers/by-slug/ab'), 404);
  assert.equal(await call('GET', '/api/sellers/by-slug/admin'), 404);
});

// =============================================================
// END OF FILE: backend/tests/importSlugRedis.test.js
// PROJECT: Rotavo Motors
// =============================================================
