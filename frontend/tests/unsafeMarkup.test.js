// =============================================================
// FILE: frontend/tests/unsafeMarkup.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A safety net against cross-site scripting and link tricks in the pages.
//   React shows typed text as plain text unless a page switches that off,
//   so this reads every file in src and fails if one:
//     - writes raw HTML (dangerouslySetInnerHTML, innerHTML, insertAdjacentHTML, document.write),
//     - runs text as code (eval, new Function),
//     - embeds another page (iframe) or uses a "javascript:" address,
//     - sends the browser to an address from code (window.open, location changes),
//     - opens a new tab (target="_blank") without rel="noopener noreferrer",
//     - builds a link address (href) from a variable outside the few
//       reviewed places listed below.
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

// Reviewed variable links: file -> why each is safe.
const DYNAMIC_HREF_OK = {
  'components/ShareListing.jsx': 'fixed https://wa.me/ start, the text is URL-encoded',
  'components/SellerContact.jsx': 'tel: with a fixed scheme, and whatsappLink() which keeps digits only',
  'pages/AccountSecurity.jsx': 'otpauth: address built by our own server for the authenticator app',
};

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(jsx?|mjs)$/.test(name) ? [full] : [];
  });
}

const all = files(SRC)
  .map((f) => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), text: readFileSync(f, 'utf8') }))
  .filter((f) => !f.rel.startsWith('i18n/'));

test('the scan finds the source files', () => {
  assert.ok(all.length > 60, `only ${all.length} files found`);
});

test('no page writes raw HTML, runs text as code or embeds another page', () => {
  const BAD = [
    /dangerouslySetInnerHTML/, /\.innerHTML\b/, /\.outerHTML\s*=/, /insertAdjacentHTML/, /document\.write\b/,
    /\beval\s*\(/, /new\s+Function\s*\(/, /<iframe\b/i, /javascript:/i,
  ];
  const found = [];
  for (const { rel, text } of all) for (const re of BAD) if (re.test(text)) found.push(`${rel}: ${re}`);
  assert.deepEqual(found, []);
});

test('no page sends the browser to an address chosen in code', () => {
  // Only a reload to the fixed home path "/" is allowed (used after closing an account).
  const text0 = (t) => t.replace(/window\.location\.assign\('\/'\)/g, '');
  const BAD = [/window\.open\s*\(/, /\blocation\.(href|assign|replace)\b/, /window\.location\s*=/];
  const found = [];
  for (const { rel, text } of all) for (const re of BAD) if (re.test(text0(text))) found.push(`${rel}: ${re}`);
  assert.deepEqual(found, []);
});

test('every link that opens a new tab has rel="noopener noreferrer"', () => {
  const found = [];
  for (const { rel, text } of all) {
    for (const m of text.matchAll(/<a\b[^>]*?>/gs)) {
      const tag = m[0];
      if (/target=["']_blank["']/.test(tag) && !/rel=["'][^"']*noopener[^"']*noreferrer|rel=["'][^"']*noreferrer[^"']*noopener/.test(tag)) {
        found.push(rel);
      }
    }
  }
  assert.deepEqual(found, []);
});

test('link addresses built from a variable only appear in reviewed files', () => {
  const offenders = [];
  for (const { rel, text } of all) {
    for (const m of text.matchAll(/\bhref=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g)) {
      const expr = m[1].trim();
      // fixed-scheme template strings are fine
      if (/^`(https:\/\/|tel:|mailto:)/.test(expr)) continue;
      if (!DYNAMIC_HREF_OK[rel]) offenders.push(`${rel}: href={${expr.slice(0, 60)}}`);
    }
  }
  assert.deepEqual(offenders, [], 'review the address, then add the file to DYNAMIC_HREF_OK with the reason');
});

test('every reviewed file in the list still exists and still builds such a link', () => {
  for (const rel of Object.keys(DYNAMIC_HREF_OK)) {
    const f = all.find((x) => x.rel === rel);
    assert.ok(f, `${rel} no longer exists: remove it from the list`);
    assert.match(f.text, /\bhref=\{/, `${rel} has no variable link any more: remove it from the list`);
  }
});

// =============================================================
// END OF FILE: frontend/tests/unsafeMarkup.test.js
// PROJECT: Rotavo Motors
// =============================================================