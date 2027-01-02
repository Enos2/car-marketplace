// =============================================================
// FILE: frontend/tests/adminPaging.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The admin Reports and Listings pages are paged: they ask the server for
//   the page kept in the address, show the shared Pagination bar when there is
//   more than one page, start again at page 1 when a filter changes, and step
//   back one page when the last item on a later page has been dealt with.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

for (const [name, file, request] of [
  ['Reports', 'src/pages/AdminReports.jsx', /limit: 50, page \}/],
  ['Listings', 'src/pages/AdminListings.jsx', /limit: 50, page \}/],
]) {
  test(`${name}: the page comes from the address and goes to the server`, () => {
    const src = read(file);
    assert.match(src, /Math\.max\(parseInt\(params\.get\('page'\), 10\) \|\| 1, 1\)/);
    assert.match(src, request);
    assert.match(src, /useEffect\(\(\) => \{ load\(\); \}, \[[^\]]*\bpage\]\)/);
  });

  test(`${name}: the shared Pagination bar is shown only for several pages`, () => {
    const src = read(file);
    assert.match(src, /import Pagination from '\.\.\/components\/Pagination'/);
    assert.match(src, /\{pages > 1 && <div className="mt-6"><Pagination page=\{page\} pages=\{pages\} onChange=\{goToPage\} \/><\/div>\}/);
  });

  test(`${name}: a new filter starts at page 1 and an emptied last page steps back`, () => {
    const src = read(file);
    assert.match(src, /p\.delete\('page'\);\s*setParams\(p\);/);
    assert.match(src, /if \(rows\.length === 0 && page > 1\) \{ goToPage\(page - 1\); return; \}/);
    assert.match(src, /if \(n > 1\) p\.set\('page', String\(n\)\); else p\.delete\('page'\);/);
  });
}

// =============================================================
// END OF FILE: frontend/tests/adminPaging.test.js
// PROJECT: Rotavo Motors
// =============================================================