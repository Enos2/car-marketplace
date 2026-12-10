// =============================================================
// FILE: backend/src/services/listingExportCsv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Turns a seller's listings into a CSV file (no database here, tested).
//   The columns use the same names as the CSV import, so an exported file
//   can be edited and imported again: make, model, trim, year, price,
//   currency, mileage, mileage_unit, vin, condition, body_type, fuel,
//   transmission, county, city, description, features, negotiable. A last
//   "status" column is for information; the import ignores it.
//   Price is written in whole shillings or dollars (the database keeps cents).
//   Cells are escaped by revenueCsv.cell, so a spreadsheet can never run
//   text as a formula. Lines end in CRLF, with a byte-order mark for Excel.
//   The VIN is included because the file goes to the listing's own seller.
// =============================================================

'use strict';

const { cell } = require('./revenueCsv');

const BOM = '\uFEFF';

const COLUMNS = [
  'make', 'model', 'trim', 'year', 'price', 'currency', 'mileage', 'mileage_unit', 'vin', 'condition',
  'body_type', 'fuel', 'transmission', 'county', 'city', 'description', 'features', 'negotiable', 'status',
];

function rowFor(v) {
  const loc = v.location || {};
  const major = Number(v.priceAmount);
  return [
    v.make, v.model, v.trim, v.year,
    Number.isFinite(major) ? Math.round(major) / 100 : '',
    v.priceCurrency, v.mileage, v.mileageUnit, v.vin, v.condition,
    v.bodyType, v.fuelType, v.transmission, loc.county, loc.city,
    v.description,
    Array.isArray(v.features) ? v.features.join('; ') : '',
    v.negotiable ? 'yes' : 'no',
    v.status,
  ];
}

/** @param {object[]} vehicles plain listing objects @returns {string} CSV text */
function buildListingsCsv(vehicles) {
  const rows = [COLUMNS, ...(Array.isArray(vehicles) ? vehicles : []).map(rowFor)];
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { COLUMNS, buildListingsCsv };

// =============================================================
// END OF FILE: backend/src/services/listingExportCsv.js
// PROJECT: Rotavo Motors
// =============================================================