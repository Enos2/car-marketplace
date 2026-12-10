// =============================================================
// FILE: backend/tests/listingExport.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the listings CSV export: the file layout, safe cells, that the
//   file can be imported again with the same prices, the controller (with
//   stand-in database calls) and that the route needs a sign-in. Also checks
//   the import stores prices in cents, like every other listing.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const Vehicle = require('../src/models/Vehicle');
const TeamMember = require('../src/models/TeamMember');
const AuditLog = require('../src/models/AuditLog');
const { buildListingsCsv, COLUMNS } = require('../src/services/listingExportCsv');
const csvImport = require('../src/services/csvImportService');
const { exportMyListings } = require('../src/controllers/listingExportController');

const ME = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);

const car = (over = {}) => ({
  make: 'Toyota', model: 'Prado', trim: 'TX', year: 2016, priceAmount: 450000000, priceCurrency: 'KES',
  mileage: 98000, mileageUnit: 'km', vin: 'JTEBU25J605012345', condition: 'used', bodyType: 'suv', fuelType: 'diesel',
  transmission: 'automatic', location: { county: 'Nairobi', city: 'Westlands' }, description: 'Clean, one owner',
  features: ['Sunroof', 'Leather'], negotiable: true, status: 'published', ...over,
});

const ENUMS = {
  condition: ['new', 'used', 'certified'],
  bodyType: ['sedan', 'suv', 'hatchback', 'pickup', 'van', 'coupe', 'wagon', 'convertible', 'motorcycle', 'other'],
  fuelType: ['petrol', 'diesel', 'hybrid', 'plug-in-hybrid', 'electric', 'other'],
  transmission: ['automatic', 'manual', 'cvt', 'other'],
};

test('the export has a header, one line per car, price in whole shillings, CRLF and a BOM', () => {
  const text = buildListingsCsv([car(), car({ make: 'Mazda', priceAmount: 99900 })]);
  assert.equal(text.charCodeAt(0), 0xfeff);
  const lines = text.slice(1).split('\r\n');
  assert.equal(lines[0], COLUMNS.join(','));
  assert.equal(lines.length, 4); // header, 2 cars, trailing empty
  assert.match(lines[1], /^Toyota,Prado,TX,2016,4500000,KES,98000,km,JTEBU25J605012345,used,suv,diesel,automatic,Nairobi,Westlands,/);
  assert.match(lines[1], /"?Sunroof; Leather"?,yes,published$/);
  assert.match(lines[2], /,999,KES,/);
});

test('hostile text cannot become a formula or break the file', () => {
  const text = buildListingsCsv([car({ make: '=HYPERLINK("x")', description: 'line1\nline2, "quoted"' })]);
  assert.ok(text.includes("'=HYPERLINK"));
  assert.ok(text.includes('"line1\nline2, ""quoted"""'));
});

test('an empty list gives just the header; junk input is safe', () => {
  assert.equal(buildListingsCsv([]).slice(1).trim(), COLUMNS.join(','));
  assert.equal(buildListingsCsv(null).slice(1).trim(), COLUMNS.join(','));
  assert.doesNotThrow(() => buildListingsCsv([{}]));
});

test('round trip: an exported file imports again with the same prices and details', () => {
  const text = buildListingsCsv([car()]);
  const { fatal, rows } = csvImport.buildRows(text, { enums: ENUMS });
  assert.equal(fatal, null);
  assert.deepEqual(rows[0].errors, []);
  const d = rows[0].data;
  assert.equal(d.priceAmount, 450000000);
  assert.equal(d.make, 'Toyota');
  assert.equal(d.mileage, 98000);
  assert.deepEqual(d.features, ['Sunroof', 'Leather']);
  assert.equal(d.negotiable, true);
});

test('import stores prices in cents, like a listing made on the website', () => {
  const header = 'make,model,year,price,mileage';
  const { rows } = csvImport.buildRows(`${header}\nToyota,Vitz,2012,"KES 650,000",90000`, { enums: ENUMS });
  assert.equal(rows[0].data.priceAmount, 65000000);
});

function run(req) {
  return new Promise((resolve, reject) => {
    const headers = {};
    const res = { set(h) { Object.assign(headers, h); }, send: (body) => resolve({ body, headers }) };
    exportMyListings(req, res, reject);
  });
}

async function withStubs(fn, { member = null } = {}) {
  const saved = { f: Vehicle.find, e: TeamMember.exists, a: AuditLog.create };
  const seen = {};
  Vehicle.find = (filter) => { seen.filter = filter; return { sort: () => ({ limit: () => ({ lean: async () => [car()] }) }) }; };
  TeamMember.exists = async () => member;
  AuditLog.create = async (doc) => { seen.audit = doc; return {}; };
  try { return await fn(seen); } finally { Vehicle.find = saved.f; TeamMember.exists = saved.e; AuditLog.create = saved.a; }
}

test('controller: exports only your own, not removed ones, as a no-store CSV download', async () => {
  await withStubs(async (seen) => {
    const out = await run({ userId: ME, user: { role: 'seller' }, query: {}, ip: '' });
    assert.deepEqual(seen.filter, { seller: ME, status: { $ne: 'removed' } });
    assert.match(out.headers['Content-Type'], /^text\/csv/);
    assert.match(out.headers['Content-Disposition'], /^attachment; filename="rotavo-listings-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.equal(out.headers['Cache-Control'], 'no-store');
    assert.equal(seen.audit.action, 'vehicles.exported');
    assert.ok(out.body.includes('Toyota'));
  });
});

test('controller: staff export the dealer’s stock; a stranger is refused', async () => {
  await withStubs(async (seen) => {
    await run({ userId: OTHER, user: { role: 'seller' }, query: { dealer: ME }, ip: '' });
    assert.equal(seen.filter.seller, ME);
  }, { member: { _id: 1 } });
  await withStubs(async () => {
    await assert.rejects(() => run({ userId: OTHER, user: { role: 'seller' }, query: { dealer: ME }, ip: '' }), (e) => e.status === 403);
  });
});

test('GET /api/vehicles/mine/export.csv needs a sign-in and is not read as a listing id', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/vehicles/mine/export.csv`);
    assert.equal(res.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/listingExport.test.js
// PROJECT: Rotavo Motors
// =============================================================