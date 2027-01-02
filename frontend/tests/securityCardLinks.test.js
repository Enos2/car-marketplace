// =============================================================
// FILE: frontend/tests/securityCardLinks.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The number cards on the admin security page open the matching entries:
//   every audit-log link names a real action (listed in docs/AUDIT.md), the
//   locked and administrator cards open the Users list, and the audit log page
//   reads its filter boxes from the address (only a well-formed day, a
//   short action).
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');
const page = read('src/pages/AdminSecurity.jsx');
const auditDoc = read('../docs/AUDIT.md');

test('every audit-log link on the security page names an action that exists', () => {
  const actions = [...page.matchAll(/<Stat to="\/admin\/audit-logs\?action=([a-z._,=]+)"/g)]
    .flatMap((m) => m[1].split(','))
    .map((a) => a.replace(/^=/, ''));
  assert.ok(actions.length >= 12, `expected many linked cards, found ${actions.length}`);
  for (const a of actions) {
    assert.ok(auditDoc.includes(`\`${a}\``), `${a} is not listed in docs/AUDIT.md`);
  }
});

test('the locked and administrator cards open the Users list', () => {
  assert.match(page, /to="\/admin\/users\?locked=1" label="Accounts locked now"/);
  assert.match(page, /to="\/admin\/users\?role=admin" label="Admins without two-factor"/);
});

test('the audit log page fills its boxes from the address, safely', () => {
  const src = read('src/pages/AdminAuditLogs.jsx');
  assert.match(src, /import \{ Link, useSearchParams \} from 'react-router-dom'/);
  assert.match(src, /params\.get\('action'\) \|\| ''\)\.slice\(0, 400\)/);
  assert.match(src, /\\d\{4\}-\\d\{2\}-\\d\{2\}/);
  assert.match(src, /useState\(first\.action\)/);
  assert.match(src, /useState\(first\)/);
});

test('the three cards that count more than one action name them all or match exactly', () => {
  assert.match(page, /action=verification\.viewed,user\.activity\.viewed"/);
  assert.match(page, /action=audit\.exported,admin\.revenue\.export"/);
  assert.match(page, /action==auth\.password\.reset"/);
});

test('the footer link to the audit log still works with a prefix', () => {
  assert.match(page, /to="\/admin\/audit-logs\?action=auth"/);
});

// =============================================================
// END OF FILE: frontend/tests/securityCardLinks.test.js
// PROJECT: Rotavo Motors
// =============================================================