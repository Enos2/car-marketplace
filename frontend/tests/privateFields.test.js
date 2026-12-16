// =============================================================
// FILE: frontend/tests/privateFields.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A safety net for the pages. The server never sends certain private
//   fields to the browser (fraud flags, photo fingerprints, internal slot
//   keys, hashed IP addresses, administrator notes). If a page starts to
//   read one of them, either the server has begun leaking it or the page
//   is built on something that does not exist. This reads every file in
//   src as text and fails when one mentions such a field name, except in
//   the few places listed below, each with the reason.
//
// Run:  cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');

// field name -> files (relative to src) that may use it, with the reason
const ALLOWED = {
  vin: {
    'pages/NewListing.jsx': 'the seller types the VIN of their own car',
    'pages/EditListing.jsx': 'the seller sees and edits the VIN of their own car',
  },
  publicPhone: {
    'pages/SellerProfileSettings.jsx': 'the seller edits their own phone number',
  },
};
// Names no page should ever read.
const NEVER = ['adminNote', 'slotKeys', 'ipHash', 'sha256', 'phash', 'storageKey', 'riskScore', 'riskReasons', 'backupCodeHashes', 'passwordHash', 'tokenHash'];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(jsx?|mjs)$/.test(name) ? [full] : [];
  });
}

// The text dictionaries are not code, and text keys such as t('detail.vin') are not
// field reads, so both are left out before looking.
const all = files(SRC)
  .map((f) => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), text: readFileSync(f, 'utf8') }))
  .filter((f) => !f.rel.startsWith('i18n/'))
  .map((f) => ({ ...f, text: f.text.replace(/\bt\(\s*(['"`])[^'"`]*\1/g, 't(') }));

// Whole-word match on a property-like use: .name, name:, 'name' or "name".
const uses = (text, name) => new RegExp(`(?:\\.|['"\`])${name}\\b|\\b${name}\\s*:`).test(text);

test('no page reads a private field that the server never sends', () => {
  const found = [];
  for (const { rel, text } of all) {
    for (const name of NEVER) if (uses(text, name)) found.push(`${rel} uses ${name}`);
  }
  assert.deepEqual(found, []);
});

test('fields that only the owner may see are read only in the owner pages listed', () => {
  const found = [];
  for (const [name, places] of Object.entries(ALLOWED)) {
    for (const { rel, text } of all) {
      if (uses(text, name) && !places[rel]) found.push(`${rel} uses ${name}`);
    }
  }
  assert.deepEqual(found, []);
});

test('the allow-list has no stale entries', () => {
  const stale = [];
  for (const [name, places] of Object.entries(ALLOWED)) {
    for (const rel of Object.keys(places)) {
      const file = all.find((f) => f.rel === rel);
      if (!file || !uses(file.text, name)) stale.push(`${rel} no longer uses ${name}`);
    }
  }
  assert.deepEqual(stale, []);
});

// =============================================================
// END OF FILE: frontend/tests/privateFields.test.js
// PROJECT: Rotavo Motors
// =============================================================