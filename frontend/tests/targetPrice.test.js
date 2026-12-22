// =============================================================
// FILE: frontend/tests/targetPrice.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the "tell me at this price" control on saved cars: typed prices
//   become minor units safely, the "since you saved it" wording is right,
//   the API helpers call the right routes, and the control is shown under
//   each saved car.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTargetInput, describeSince } from '../src/utils/targetPrice.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

test('parseTargetInput turns typed shillings into minor units', () => {
  assert.equal(parseTargetInput('3,500,000'), 350000000);
  assert.equal(parseTargetInput(' 3 500 000 '), 350000000);
  assert.equal(parseTargetInput('1'), 100);
});

test('parseTargetInput refuses anything that is not a whole number above 0', () => {
  for (const bad of ['', '0', '-5', '1.5', '1e6', 'abc', '12abc', null, undefined, '999999999999', '100000001']) {
    assert.equal(parseTargetInput(bad), null, String(bad));
  }
});

test('describeSince', () => {
  assert.deepEqual(describeSince({ percent: -4.8 }), { kind: 'down', pct: 4.8 });
  assert.deepEqual(describeSince({ percent: 2 }), { kind: 'up', pct: 2 });
  assert.deepEqual(describeSince({ percent: 0 }), { kind: 'same', pct: 0 });
  assert.equal(describeSince(null), null);
  assert.equal(describeSince({}), null);
  assert.equal(describeSince({ percent: NaN }), null);
});

test('the API helpers call the favourites target routes', () => {
  const api = read('src/services/api.js');
  assert.match(api, /api\.put\(`\/favorites\/\$\{encodeURIComponent\(vehicleId\)\}\/target`, \{ amount: amountMinor \}\)/);
  assert.match(api, /api\.delete\(`\/favorites\/\$\{encodeURIComponent\(vehicleId\)\}\/target`\)/);
});

test('the control is shown under every saved car and never sends a price at or above today\'s', () => {
  assert.match(read('src/pages/Favorites.jsx'), /<VehicleCard vehicle=\{v\} \/>\s*<TargetPriceControl vehicle=\{v\} \/>/);
  const card = read('src/components/TargetPriceControl.jsx');
  assert.match(card, /minor >= vehicle\.priceAmount/);
  assert.match(card, /parseTargetInput\(text\)/);
});

// =============================================================
// END OF FILE: frontend/tests/targetPrice.test.js
// PROJECT: Rotavo Motors
// =============================================================