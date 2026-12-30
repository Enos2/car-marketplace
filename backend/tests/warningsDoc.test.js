// =============================================================
// FILE: backend/tests/securityDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   docs/SECURITY.md names test files, documents and npm scripts as the
//   automatic checks behind each protection. A name that points at nothing is
//   a claim nobody checks, so this test fails when:
//     - a test file named in the table does not exist;
//     - a document named in the table does not exist;
//     - an `npm run ...` script named in the table is missing from the
//       package.json files;
//     - the Admin warnings row stops mentioning stopped jobs, failing emails and
//       password-reset floods.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const doc = fs.readFileSync(path.join(root, 'docs', 'SECURITY.md'), 'utf8');
const table = doc.split('## What is protected, and how')[1].split('## What we keep')[0];

const exists = (...p) => fs.existsSync(path.join(root, ...p));

test('every test file named in the table exists', () => {
  const full = [...table.matchAll(/`((?:backend|frontend)\/tests\/[\w./-]+\.test\.jsx?)`/g)].map((m) => m[1]);
  assert.ok(full.length >= 10, 'expected several full test paths');
  for (const f of full) assert.ok(exists(...f.split('/')), `${f} does not exist`);
  // Short names ("securityAlerts.test.js") are backend tests unless a full path says otherwise.
  const short = [...table.matchAll(/`([\w-]+\.test\.jsx?)`/g)].map((m) => m[1]);
  assert.ok(short.length >= 5, 'expected several short test names');
  for (const f of short) {
    assert.ok(exists('backend', 'tests', f) || exists('frontend', 'tests', f), `${f} does not exist`);
  }
});

test('every document named in the table exists', () => {
  const docs = [...table.matchAll(/`docs\/([\w.-]+\.md)`/g)].map((m) => m[1]);
  assert.ok(docs.length >= 3);
  for (const f of docs) assert.ok(exists('docs', f), `docs/${f} does not exist`);
});

test('every npm script named in the table exists in a package.json', () => {
  const scripts = new Set();
  for (const pkg of ['backend', 'frontend', '.']) {
    const p = path.join(root, pkg, 'package.json');
    if (fs.existsSync(p)) Object.keys(JSON.parse(fs.readFileSync(p, 'utf8')).scripts || {}).forEach((s) => scripts.add(s));
  }
  const named = [...table.matchAll(/`npm run ([\w:-]+)`/g)].map((m) => m[1]);
  assert.ok(named.length >= 3);
  for (const s of named) assert.ok(scripts.has(s), `npm run ${s} is not a script`);
});

test('the admin warnings row mentions stopped jobs and failing emails', () => {
  const row = table.split('\n').find((l) => l.startsWith('| Admin warnings'));
  assert.ok(row, 'Admin warnings row missing');
  assert.match(row, /background job/);
  assert.match(row, /emails keep failing/);
  assert.match(row, /password-reset requests/);
  assert.match(doc, /addresses with no account are recorded/);
  assert.match(doc, /memory of one server/);
});

// =============================================================
// END OF FILE: backend/tests/securityDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================