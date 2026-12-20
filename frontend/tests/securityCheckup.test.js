// =============================================================
// FILE: frontend/tests/securityCheckup.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the security checkup card: it is mounted at the top of the
//   account security page, it reads the checkup from the API, shows
//   progress in a way screen readers can use, never claims "done" for a
//   to-do item, and says so when it cannot load.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

test('the card is mounted first on the account security page', () => {
  const page = read('src/pages/AccountSecurity.jsx');
  assert.match(page, /import SecurityCheckup from '\.\.\/components\/SecurityCheckup'/);
  assert.match(page, /<div className="mt-8 space-y-6">\s*<SecurityCheckup \/>/);
});

test('the API helper calls the checkup route', () => {
  assert.match(read('src/services/api.js'), /checkup: \(\) => api\.get\('\/auth\/checkup'\)/);
});

test('the card is accessible and honest', () => {
  const src = read('src/components/SecurityCheckup.jsx');
  assert.match(src, /role="progressbar"/);
  assert.match(src, /aria-valuenow=\{data\.done\}/);
  assert.match(src, /aria-labelledby="checkup-title"/);
  assert.match(src, /\(done\)/);
  assert.match(src, /\(to do\)/);
  assert.match(src, /role="alert"/, 'a load failure is announced');
  assert.match(src, /let alive = true/, 'no state change after the page is left');
});

// =============================================================
// END OF FILE: frontend/tests/securityCheckup.test.js
// PROJECT: Rotavo Motors
// =============================================================