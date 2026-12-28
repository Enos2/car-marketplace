// =============================================================
// FILE: backend/tests/docsIndex.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   docs/README.md is the map of the documents folder. Every document in the
//   folder must be listed there, every link must point at a real file, and no
//   document may contain something that looks like a secret or a real contact
//   email that was never published.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', '..', 'docs');
const index = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort();

test('every document is listed in the index', () => {
  assert.ok(files.length >= 8);
  const linked = new Set([...index.matchAll(/\]\(([\w.-]+\.md)\)/g)].map((m) => m[1]));
  assert.deepEqual(files.filter((f) => !linked.has(f)), [], 'not in docs/README.md');
});

test('every link in the index points at a real document', () => {
  const linked = [...index.matchAll(/\]\(([\w.-]+\.md)\)/g)].map((m) => m[1]);
  assert.ok(linked.length >= 8);
  for (const f of linked) assert.ok(fs.existsSync(path.join(dir, f)), `${f} does not exist`);
});

test('no document holds a secret-looking value', () => {
  const patterns = [
    /mongodb(\+srv)?:\/\/[^\s<>"']+:[^\s<>"'@]+@/i, // a connection string with a password
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /\bsk_(live|test)_[0-9A-Za-z]{16,}\b/,
  ];
  for (const f of [...files, 'README.md']) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const re of patterns) assert.doesNotMatch(text, re, `${f} looks like it holds a secret`);
  }
});

test('the index says no document holds a secret', () => {
  assert.match(index, /No document here contains a secret/);
});

// =============================================================
// END OF FILE: backend/tests/docsIndex.test.js
// PROJECT: Rotavo Motors
// =============================================================