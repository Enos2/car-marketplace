// =============================================================
// FILE: backend/src/services/vehicleHistoryService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "history and condition" details a seller can state about a car:
//   number of owners, service history, accident-free, logbook in hand,
//   where the car came from, and whether it was inspected (by whom, when).
//   Pure (no database).
//     cleanHistory(input)    checks a seller's input and returns the exact
//                            shape that is stored; throws a 400 for bad values
//     readHistory(stored)    the same shape from stored data, never throws
//     sameHistory(a, b)      true when two histories say the same thing
//     historyFilled(h)       how many of the 6 questions are answered
//   These are the SELLER'S STATEMENTS. Rotavo Motors does not verify them, and
//   buyers are told so on the page. Unknown keys are dropped, so nothing else
//   can be stored through this door.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const SERVICE = ['unknown', 'none', 'partial', 'full'];
const YES_NO = ['unknown', 'yes', 'no'];
const ORIGIN = ['unknown', 'local', 'imported'];
const MAX_OWNERS = 20;

const DEFAULTS = Object.freeze({
  owners: null,
  serviceHistory: 'unknown',
  accidentFree: 'unknown',
  logbookInHand: 'unknown',
  origin: 'unknown',
  inspected: false,
  inspectedBy: '',
  inspectionDate: null,
});

function oneOf(value, list, name) {
  const v = value === undefined || value === null || value === '' ? 'unknown' : value;
  if (typeof v !== 'string' || !list.includes(v)) throw ApiError.badRequest(`Choose a valid value for ${name}`);
  return v;
}

function cleanOwners(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : /^\d{1,3}$/.test(String(value).trim()) ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > MAX_OWNERS) {
    throw ApiError.badRequest(`Owners must be a whole number from 1 to ${MAX_OWNERS}`);
  }
  return n;
}

function cleanDate(value, now) {
  if (value === undefined || value === null || value === '') return null;
  const s = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw ApiError.badRequest('Inspection date must look like 2026-03-15');
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw ApiError.badRequest('Inspection date is not a real date');
  if (d.getUTCFullYear() < 2000) throw ApiError.badRequest('Inspection date is too old');
  if (d.getTime() > now.getTime() + 24 * 3600 * 1000) throw ApiError.badRequest('Inspection date cannot be in the future');
  return d;
}

function cleanText(value, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw ApiError.badRequest('Inspector name must be text');
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanBool(value) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false' || value === undefined || value === null || value === '') return false;
  throw ApiError.badRequest('Inspected must be yes or no');
}

/** @returns the stored shape; a null/undefined input resets everything to "unknown". */
function cleanHistory(input, now = new Date()) {
  if (input === undefined || input === null) return { ...DEFAULTS };
  if (typeof input !== 'object' || Array.isArray(input)) throw ApiError.badRequest('History must be an object');
  const inspected = cleanBool(input.inspected);
  return {
    owners: cleanOwners(input.owners),
    serviceHistory: oneOf(input.serviceHistory, SERVICE, 'service history'),
    accidentFree: oneOf(input.accidentFree, YES_NO, 'accident-free'),
    logbookInHand: oneOf(input.logbookInHand, YES_NO, 'logbook'),
    origin: oneOf(input.origin, ORIGIN, 'origin'),
    inspected,
    // Who and when only make sense for a car that was inspected.
    inspectedBy: inspected ? cleanText(input.inspectedBy, 80) : '',
    inspectionDate: inspected ? cleanDate(input.inspectionDate, now) : null,
  };
}

/** Same shape from whatever is stored (a Mongoose document, a plain object or nothing). */
function readHistory(stored) {
  const s = stored && typeof stored.toObject === 'function' ? stored.toObject() : stored;
  try {
    return cleanHistory(s || null);
  } catch {
    return { ...DEFAULTS };
  }
}

function sameHistory(a, b) {
  return JSON.stringify(readHistory(a)) === JSON.stringify(readHistory(b));
}

/** Number of the 6 questions the seller answered (owners, service, accident, logbook, origin, inspection). */
function historyFilled(history) {
  const h = readHistory(history);
  return [
    h.owners !== null,
    h.serviceHistory !== 'unknown',
    h.accidentFree !== 'unknown',
    h.logbookInHand !== 'unknown',
    h.origin !== 'unknown',
    h.inspected,
  ].filter(Boolean).length;
}

module.exports = { SERVICE, YES_NO, ORIGIN, MAX_OWNERS, DEFAULTS, cleanHistory, readHistory, sameHistory, historyFilled };

// =============================================================
// END OF FILE: backend/src/services/vehicleHistoryService.js
// PROJECT: Rotavo Motors
// =============================================================
