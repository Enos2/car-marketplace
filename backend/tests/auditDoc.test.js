// =============================================================
// FILE: backend/tests/auditDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   docs/AUDIT.md must list every audit action the code writes, and nothing
//   that no longer exists. The code is scanned for dotted action names on lines
//   that write to the audit log. A few actions are built from a prefix and a
//   word (for example `vehicle.` plus approve), so a documented action may also
//   be found as a prefix written as a template plus the word as a quoted string.
//   Also: no entry in the document mentions a password, token or email value.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const doc = fs.readFileSync(path.join(root, '..', 'docs', 'AUDIT.md'), 'utf8');

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return e.name.endsWith('.js') ? [p] : [];
  });
}

const files = sourceFiles(path.join(root, 'src'));
const sources = files.map((f) => ({ f, text: fs.readFileSync(f, 'utf8') }));
const all = sources.map((s) => s.text).join('\n');

// Files that only READ or list actions, never write them.
const READERS = new Set(['accountActivity.js', 'securityCheckup.js', 'securityCheckupController.js', 'adminSecurityController.js', 'auditCsv.js', 'Notification.js']);

function writtenLiterals() {
  const found = new Set();
  for (const { f, text } of sources) {
    if (READERS.has(path.basename(f))) continue;
    for (const line of text.split('\n')) {
      if (!/(action\b|audit\w*\(|writeAudit\()/.test(line)) continue;
      for (const m of line.matchAll(/'([a-z_]+(?:\.[a-z_]+)+)'/g)) found.add(m[1]);
    }
  }
  return found;
}

const documented = new Set([...doc.matchAll(/^\|\s*`([a-z_]+(?:\.[a-z_]+)+)`\s*\|/gm)].map((m) => m[1]));

test('the document lists a good number of actions', () => {
  assert.ok(documented.size >= 50, `only ${documented.size} actions documented`);
});

test('every audit action the code writes is documented', () => {
  const missing = [...writtenLiterals()].filter((a) => !documented.has(a));
  assert.deepEqual(missing, [], 'written by the code but missing from docs/AUDIT.md');
});

test('every documented action still exists in the code', () => {
  const literals = writtenLiterals();
  const gone = [];
  for (const a of documented) {
    if (literals.has(a)) continue;
    const i = a.indexOf('.');
    const prefix = a.slice(0, i + 1);
    const word = a.slice(i + 1);
    const built = all.includes(`\`${prefix}\${`) && (all.includes(`'${word}'`) || all.includes(`"${word}"`));
    if (!built) gone.push(a);
  }
  assert.deepEqual(gone, [], 'in docs/AUDIT.md but not in the code');
});

test('the document never promises to hold secrets or addresses', () => {
  assert.match(doc, /never a password, a token, an email address or message text/);
  assert.doesNotMatch(doc, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
});

test('the warnings that read the audit log are the ones named in the document', () => {
  const warnings = fs.readFileSync(path.join(root, '..', 'docs', 'WARNINGS.md'), 'utf8');
  for (const code of ['signups_burst', 'credential_stuffing', 'token_reuse', 'reset_flood', 'mfa_disabled', 'mfa_locked', 'email_change_failures']) {
    assert.match(doc, new RegExp('`' + code + '`'), `${code} is not named in AUDIT.md`);
    assert.match(warnings, new RegExp('`' + code + '`'), `${code} is not in WARNINGS.md`);
  }
});

// =============================================================
// END OF FILE: backend/tests/auditDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================