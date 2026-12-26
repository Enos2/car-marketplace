// =============================================================
// FILE: backend/tests/dependencyPins.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Supply-chain safety. Every package in package.json must have a real
//   version range ("^1.2.3"), never "*", "latest" or an empty range. A
//   wildcard lets a fresh install pull in a brand-new (possibly hijacked)
//   release without anyone choosing it. The lock file must exist too, and the
//   installed version of every direct dependency must satisfy its range.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const GROUPS = ['dependencies', 'optionalDependencies', 'devDependencies'];

function all() {
  const rows = [];
  for (const g of GROUPS) for (const [name, range] of Object.entries(pkg[g] || {})) rows.push({ g, name, range });
  return rows;
}

test('no package uses a wildcard, "latest" or an empty range', () => {
  const bad = all().filter((r) => !/^[\^~]?\d+\.\d+\.\d+$/.test(r.range)).map((r) => `${r.g}: ${r.name}@${r.range}`);
  assert.deepEqual(bad, []);
});

test('the lock file is present', () => {
  assert.ok(fs.existsSync(path.join(root, 'package-lock.json')));
});

test('every installed direct dependency is at least the version the range asks for', () => {
  const tooOld = [];
  for (const r of all()) {
    const file = path.join(root, 'node_modules', ...r.name.split('/'), 'package.json');
    if (!fs.existsSync(file)) continue; // optional packages may be absent
    const installed = JSON.parse(fs.readFileSync(file, 'utf8')).version.split('.').map(Number);
    const wanted = r.range.replace(/^[\^~]/, '').split('.').map(Number);
    const [a, b, c] = installed;
    const [x, y, z] = wanted;
    const sameMajor = a === x;
    const atLeast = a > x || (a === x && (b > y || (b === y && c >= z)));
    if (!sameMajor || !atLeast) tooOld.push(`${r.name}: installed ${installed.join('.')}, range ${r.range}`);
  }
  assert.deepEqual(tooOld, []);
});

// =============================================================
// END OF FILE: backend/tests/dependencyPins.test.js
// PROJECT: Rotavo Motors
// =============================================================