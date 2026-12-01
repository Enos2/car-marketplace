// =============================================================
// FILE: backend/src/services/vinService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   VIN and chassis-number helpers (pure functions, no database).
//
//   Two kinds of identifier are accepted, because many cars sold in
//   Kenya are Japanese imports that have a short chassis number
//   instead of a 17-character VIN:
//     vin      exactly 17 characters, letters A-Z except I, O and Q,
//              and digits (ISO 3779).
//     chassis  5 to 20 characters: letters, digits and "-", starting
//              with a letter or digit and containing at least one digit
//              (for example GRX130-1234567). A 17-character value that
//              is not a valid VIN is refused, not treated as a chassis number.
//   Spaces are removed and letters are upper-cased.
//
//   The VIN check digit (position 9) is only required by North American
//   vehicles, so a mismatch is NOT an error here; checkDigitValid() just
//   reports it for moderators.
//
//   Privacy: the public page shows only a masked value, so a scammer
//   cannot copy a real car's full VIN into a fake listing. The seller and
//   moderators see the full value.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const CHASSIS_RE = /^[A-Z0-9][A-Z0-9-]{4,19}$/;

const TRANSLITERATION = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Tidy what a person typed: remove spaces, upper-case. Never throws. */
function normalize(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, '').toUpperCase();
}

/** @returns {'vin'|'chassis'|null} */
function classify(value) {
  const v = normalize(value);
  if (VIN_RE.test(v)) return 'vin';
  // Exactly 17 characters but not a valid VIN is almost certainly a typo (or an
  // I, O or Q swapped in to dodge duplicate detection), so it is not accepted as a chassis number.
  if (v.length === 17) return null;
  if (CHASSIS_RE.test(v) && /\d/.test(v)) return 'chassis';
  return null;
}

/** ISO 3779 check digit (position 9). Only meaningful for North American VINs. */
function checkDigitValid(value) {
  const v = normalize(value);
  if (!VIN_RE.test(v)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i += 1) {
    const ch = v[i];
    const n = /\d/.test(ch) ? Number(ch) : TRANSLITERATION[ch];
    sum += n * WEIGHTS[i];
  }
  const remainder = sum % 11;
  return v[8] === (remainder === 10 ? 'X' : String(remainder));
}

/**
 * For a request body field. undefined stays undefined (not provided);
 * null or "" means "no VIN" and returns "".
 * @returns {string|undefined} the normalised identifier
 * @throws {ApiError} 400 INVALID_VIN
 */
function cleanVin(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return '';
  if (typeof value !== 'string') throw ApiError.badRequest('VIN must be text').withCode('INVALID_VIN');
  const v = normalize(value);
  if (!v) return '';
  if (!classify(v)) {
    throw ApiError.badRequest(
      'Enter a 17-character VIN (no I, O or Q) or a chassis number of 5 to 20 letters, digits and dashes'
    ).withCode('INVALID_VIN');
  }
  return v;
}

/** "JTM••••••••1234": first 3 and last 4 shown. Short chassis numbers show only the last 3. */
function mask(value) {
  const v = normalize(value);
  if (!v) return '';
  if (v.length >= 10) return `${v.slice(0, 3)}${'•'.repeat(v.length - 7)}${v.slice(-4)}`;
  return `${'•'.repeat(Math.max(0, v.length - 3))}${v.slice(-3)}`;
}

module.exports = { normalize, classify, checkDigitValid, cleanVin, mask };

// =============================================================
// END OF FILE: backend/src/services/vinService.js
// PROJECT: Rotavo Motors
// =============================================================
