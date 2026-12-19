// =============================================================
// FILE: backend/tests/envExample.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Keeps the settings list honest. The project-root `.env.example` is the
//   list a new owner copies to `.env`, so:
//     1. Every setting the server code reads (process.env.NAME in
//        backend/src) appears in `.env.example`, either set or as a
//        commented-out example. A setting added to the code but not to the
//        list fails this test, so nobody has to find out from a crash.
//     2. Every backend setting listed there is really used by the code, so
//        the list does not fill up with names that do nothing.
//     3. The example holds no real-looking secret: values for secret-named
//        settings must be empty, an obvious placeholder, or a sample word.
//   The VITE_* lines belong to the website, not the server, and are skipped
//   in check 2.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(__dirname, '..', 'src');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return e.name.endsWith('.js') ? [p] : [];
  });
}

const used = new Set();
for (const file of walk(SRC)) {
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) used.add(m[1]);
}

const exampleText = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
const documented = new Map(); // name -> value (first occurrence)
for (const line of exampleText.split('\n')) {
  const m = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]+)=(.*)$/);
  if (m && !documented.has(m[1])) documented.set(m[1], m[2].trim());
}

/** Set by the platform or the test runner, not by the owner. */
const NOT_OWNER_SETTINGS = [];

test('the scan found the settings (not an empty list)', () => {
  assert.ok(used.size > 40, `only ${used.size} settings found in the code`);
  assert.ok(documented.size > 40, `only ${documented.size} settings found in .env.example`);
});

test('every setting the server reads is listed in .env.example', () => {
  const missing = [...used].filter((n) => !documented.has(n) && !NOT_OWNER_SETTINGS.includes(n)).sort();
  assert.deepEqual(missing, [], `Add these to .env.example: ${missing.join(', ')}`);
});

test('every backend setting listed in .env.example is used by the code', () => {
  const unused = [...documented.keys()].filter((n) => !n.startsWith('VITE_') && !used.has(n)).sort();
  assert.deepEqual(unused, [], `Listed but never read: ${unused.join(', ')}`);
});

test('secret-named settings in .env.example hold no real-looking value', () => {
  const SECRET_NAME = /(SECRET|PASSWORD|PASS|TOKEN|KEY|PRIVATE)/;
  const bad = [];
  for (const [name, value] of documented) {
    if (!SECRET_NAME.test(name)) continue;
    const v = value.replace(/^['"]|['"]$/g, '').replace(/\s+#.*$/, '');
    if (v === '' || /^(true|false)$/i.test(v)) continue; // an on/off switch holds no secret
    if (/change|example|your|placeholder|replace|generate|xxxx|dummy|sample|test|dev/i.test(v)) continue;
    bad.push(name);
  }
  assert.deepEqual(bad, [], `These look like real secrets in .env.example: ${bad.join(', ')}`);
});

// =============================================================
// END OF FILE: backend/tests/envExample.test.js
// PROJECT: Rotavo Motors
// =============================================================