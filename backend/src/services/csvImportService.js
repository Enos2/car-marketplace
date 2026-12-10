// =============================================================
// FILE: backend/src/services/csvImportService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Turns a dealer's CSV file into listing drafts. Pure functions.
//     - parseCsv(text)             rows of cells (quotes, "" escapes,
//                                  CRLF and a leading BOM handled)
//     - buildRows(text, opts)      one result per data row:
//                                  { line, data, errors[], warnings[] }
//
//   Columns (header names are case-insensitive; spaces, "-" and "_"
//   are interchangeable; common aliases are accepted):
//     required:  make, model, year, price, mileage
//                (price is in whole shillings or dollars, e.g. 4500000; it is
//                stored in minor units like every other listing price)
//     optional:  currency (KES|USD, default KES), trim, vin (VIN or
//                chassis number), condition,
//                body_type, fuel, transmission, county, city,
//                description, features (separated by ; or |),
//                negotiable (yes/no), mileage_unit (km|mi)
//
//   This service only reads and tidies values. The real validation is
//   done by the Vehicle model in the controller, so a CSV row can never
//   do more than a normal "create listing" request could.
//   Limits: MAX_ROWS rows, MAX_CELL characters per cell.
// =============================================================

'use strict';

const { cleanVin } = require('./vinService');

const MAX_ROWS = 100;
const MAX_CELL = 5000;

const ALIASES = {
  make: ['make', 'brand', 'manufacturer'],
  model: ['model'],
  year: ['year', 'model_year', 'yom'],
  price: ['price', 'price_amount', 'asking_price'],
  currency: ['currency', 'price_currency'],
  mileage: ['mileage', 'odometer', 'km', 'kms'],
  mileageUnit: ['mileage_unit', 'odometer_unit', 'unit'],
  trim: ['trim', 'variant'],
  vin: ['vin', 'chassis', 'chassis_number', 'chassis_no'],
  condition: ['condition'],
  bodyType: ['body_type', 'body', 'bodytype'],
  fuelType: ['fuel', 'fuel_type'],
  transmission: ['transmission', 'gearbox'],
  county: ['county', 'region'],
  city: ['city', 'town', 'location'],
  description: ['description', 'details', 'notes'],
  features: ['features', 'options'],
  negotiable: ['negotiable'],
};

const SYNONYMS = {
  bodyType: { saloon: 'sedan', 'pick-up': 'pickup', 'pick up': 'pickup', truck: 'pickup', 'station wagon': 'wagon', estate: 'wagon', minivan: 'van', crossover: 'suv' },
  fuelType: { gasoline: 'petrol', gas: 'petrol', ev: 'electric', 'plug in hybrid': 'plug-in-hybrid', phev: 'plug-in-hybrid' },
  transmission: { auto: 'automatic', at: 'automatic', mt: 'manual', stick: 'manual' },
  condition: { 'brand new': 'new', 'foreign used': 'used', 'locally used': 'used', 'pre-owned': 'used' },
};

/** @returns {string[][]} */
function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(cell); cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else {
      cell += c;
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

function normHeader(h) {
  return String(h || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function headerMap(headerRow) {
  const idx = {};
  headerRow.forEach((h, i) => {
    const n = normHeader(h);
    for (const [field, names] of Object.entries(ALIASES)) {
      if (names.includes(n) && idx[field] === undefined) idx[field] = i;
    }
  });
  return idx;
}

function clean(v) {
  // eslint-disable-next-line no-control-regex
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, MAX_CELL);
}

function toNumber(v) {
  const s = clean(v).replace(/[,\s]/g, '').replace(/^(kes|ksh|ksh\.|usd|\$)/i, '').replace(/(km|kms|mi|miles)$/i, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function normEnum(field, v, allowed) {
  const s = clean(v).toLowerCase();
  if (!s) return undefined;
  const mapped = (SYNONYMS[field] && SYNONYMS[field][s]) || s;
  return allowed && !allowed.includes(mapped) ? { invalid: s } : mapped;
}

/**
 * @param {string} text the CSV
 * @param {{ maxRows?:number, enums?:{condition?:string[],bodyType?:string[],fuelType?:string[],transmission?:string[]} }} [opts]
 * @returns {{ fatal: string|null, rows: Array<{line:number,data:object,errors:string[],warnings:string[]}> }}
 */
function buildRows(text, { maxRows = MAX_ROWS, enums = {} } = {}) {
  const table = parseCsv(text);
  if (table.length < 2) return { fatal: 'The file needs a header row and at least one listing', rows: [] };

  const idx = headerMap(table[0]);
  const missing = ['make', 'model', 'year', 'price', 'mileage'].filter((f) => idx[f] === undefined);
  if (missing.length) return { fatal: `Missing column(s): ${missing.join(', ')}`, rows: [] };
  if (table.length - 1 > maxRows) return { fatal: `Too many rows: at most ${maxRows} listings per import`, rows: [] };

  const seen = new Map();
  const rows = table.slice(1).map((cells, i) => {
    const line = i + 2; // the header is line 1
    const get = (f) => (idx[f] === undefined ? '' : clean(cells[idx[f]]));
    const errors = [];
    const warnings = [];

    const data = {
      make: get('make'),
      model: get('model'),
      priceCurrency: (get('currency') || 'KES').toUpperCase(),
    };
    if (!data.make) errors.push('make is required');
    if (!data.model) errors.push('model is required');
    if (!['KES', 'USD'].includes(data.priceCurrency)) errors.push('currency must be KES or USD');

    const year = toNumber(get('year'));
    if (year === null || Number.isNaN(year) || !Number.isInteger(year)) errors.push('year must be a whole number'); else data.year = year;
    const price = toNumber(get('price'));
    if (price === null || Number.isNaN(price) || price < 0) errors.push('price must be a number'); else data.priceAmount = Math.round(price * 100);
    const mileage = toNumber(get('mileage'));
    if (mileage === null || Number.isNaN(mileage) || mileage < 0) errors.push('mileage must be a number'); else data.mileage = mileage;

    const unit = get('mileageUnit').toLowerCase();
    if (unit) { if (['km', 'mi'].includes(unit)) data.mileageUnit = unit; else errors.push('mileage_unit must be km or mi'); }

    for (const [field, allowed] of [['condition', enums.condition], ['bodyType', enums.bodyType], ['fuelType', enums.fuelType], ['transmission', enums.transmission]]) {
      const v = normEnum(field, get(field), allowed);
      if (v && v.invalid) errors.push(`${field}: "${v.invalid}" is not an allowed value`);
      else if (v) data[field] = v;
    }

    if (get('trim')) data.trim = get('trim');
    if (get('vin')) {
      try { data.vin = cleanVin(get('vin')); } catch (err) { errors.push(`vin: ${err.message}`); }
    }
    if (get('description')) data.description = get('description').slice(0, 5000);
    if (get('county') || get('city')) data.location = { country: 'Kenya', county: get('county'), city: get('city') };
    if (get('features')) data.features = get('features').split(/[;|]/).map((f) => f.trim()).filter(Boolean).slice(0, 30);
    const neg = get('negotiable').toLowerCase();
    if (neg) data.negotiable = ['yes', 'y', 'true', '1'].includes(neg);

    const key = [data.make, data.model, data.year, data.priceAmount, data.mileage].join('|').toLowerCase();
    if (seen.has(key)) warnings.push(`looks like a duplicate of line ${seen.get(key)}`); else seen.set(key, line);

    return { line, data, errors, warnings };
  });

  return { fatal: null, rows };
}

module.exports = { MAX_ROWS, MAX_CELL, parseCsv, buildRows };

// =============================================================
// END OF FILE: backend/src/services/csvImportService.js
// PROJECT: Rotavo Motors
// =============================================================