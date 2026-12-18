// =============================================================
// FILE: backend/tests/adminAuditCoverage.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Everything an administrator changes, and every time an administrator
//   opens a person's private identity details or copies the audit trail,
//   must leave an entry in the audit log. A source-level check, so a new
//   admin action added later without an audit entry fails here:
//     1. every data-changing admin route's handler writes an audit entry,
//     2. the handlers that read private identity details or export the
//        trail also write one,
//     3. no other file decrypts the national ID without writing an entry.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');

const controllers = fs
  .readdirSync(path.join(SRC, 'controllers'))
  .map((f) => ({ file: `controllers/${f}`, text: read(`controllers/${f}`) }));

function handlerBody(name) {
  for (const c of controllers) {
    const i = c.text.search(new RegExp(`const ${name} = asyncHandler`));
    if (i < 0) continue;
    const next = c.text.indexOf('\nconst ', i + 10);
    return { file: c.file, body: c.text.slice(i, next > 0 ? next : undefined) };
  }
  return null;
}

// the ways this code base writes an entry: audit.record(...), writeAudit(...), audit(req, ...), AuditLog.create(...)
const WRITES_AUDIT = /\bwriteAudit\(|\baudit\.record\(|\baudit\(\s*req|\bAuditLog\.create\(/;

test('every data-changing admin route has a handler that writes an audit entry', () => {
  const routes = read('routes/adminRoutes.js');
  const names = [...routes.matchAll(/router\.(?:post|patch|put|delete)\([^\n]*?,\s*([A-Za-z.]+)\);/g)].map((m) => m[1].split('.').pop());
  assert.ok(names.length >= 8, `expected at least 8 admin write routes, found ${names.length}`);
  const missing = [];
  for (const n of names) {
    const h = handlerBody(n);
    if (!h) missing.push(`${n}: handler not found`);
    else if (!WRITES_AUDIT.test(h.body)) missing.push(`${n} (${h.file}): no audit entry`);
  }
  assert.deepEqual(missing, []);
});

test('opening private identity details and exporting the audit trail are themselves audited', () => {
  for (const name of ['getVerification', 'exportAuditLogs']) {
    const h = handlerBody(name);
    assert.ok(h, `${name} not found`);
    assert.match(h.body, WRITES_AUDIT, `${name} writes no audit entry`);
  }
});

test('only audited code may decrypt a seller\'s national ID', () => {
  const offenders = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.js')) {
        const text = fs.readFileSync(p, 'utf8');
        const rel = path.relative(SRC, p).split(path.sep).join('/');
        // the service defines it, the model stores it
        if (/^services\/sellerVerification|^models\//.test(rel)) continue;
        if (/\bopenIdentity\s*\(/.test(text) && !WRITES_AUDIT.test(text)) offenders.push(rel);
      }
    }
  })(SRC);
  assert.deepEqual(offenders, []);
});

// =============================================================
// END OF FILE: backend/tests/adminAuditCoverage.test.js
// PROJECT: Rotavo Motors
// =============================================================