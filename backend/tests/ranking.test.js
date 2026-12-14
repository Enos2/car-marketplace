// =============================================================
// FILE: frontend/tests/routes.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A safety net for the page table in src/App.jsx. It reads the file as
//   text and checks that:
//     - every /admin page is wrapped in RequireAdmin;
//     - every /seller page (and /team/accept) is wrapped in RequireSeller;
//     - the private buyer pages (account, messages, notifications, offers,
//       viewings, favourites, saved searches) are wrapped in RequireAuth;
//     - the public pages listed here stay public (so a guard is not added
//       by mistake and the unsubscribe or sign-in links keep working);
//     - every page file that App.jsx loads really exists.
//   The server checks permissions too; this keeps the screens consistent
//   with it and stops a page being left open by a copy-and-paste slip.
//
// Run:  cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');

const routes = [...source.matchAll(/<Route\s+path="([^"]+)"\s+element=\{(.+)\}\s*\/>/g)].map(([, p, el]) => ({
  path: p,
  element: el,
  guard: (/^<(Require\w+)>/.exec(el) || [])[1] || null,
}));

const guardOf = (p) => (routes.find((r) => r.path === p) || {}).guard;

test('the walker found the route table', () => {
  assert.ok(routes.length > 60, `only ${routes.length} routes found`);
  assert.ok(routes.some((r) => r.path === '/vehicles/:id'));
});

test('every /admin page is wrapped in RequireAdmin', () => {
  const admin = routes.filter((r) => r.path === '/admin' || r.path.startsWith('/admin/'));
  assert.ok(admin.length >= 15);
  assert.deepEqual(admin.filter((r) => r.guard !== 'RequireAdmin').map((r) => r.path), []);
});

test('every /seller page and the team invitation page are wrapped in RequireSeller', () => {
  const seller = routes.filter((r) => r.path === '/seller' || r.path.startsWith('/seller/') || r.path === '/team/accept');
  assert.ok(seller.length >= 15);
  assert.deepEqual(seller.filter((r) => r.guard !== 'RequireSeller').map((r) => r.path), []);
});

test('private buyer pages need sign-in', () => {
  const prefixes = ['/account', '/messages', '/notifications', '/offers', '/viewings', '/favorites', '/saved-searches'];
  for (const prefix of prefixes) {
    const area = routes.filter((r) => r.path === prefix || r.path.startsWith(`${prefix}/`));
    assert.ok(area.length > 0, `${prefix}: no pages found`);
    assert.deepEqual(area.filter((r) => r.guard !== 'RequireAuth').map((r) => r.path), [], `${prefix} has an open page`);
  }
});

test('public pages stay public', () => {
  const PUBLIC = [
    '/', '/vehicles', '/vehicles/:id', '/vehicles/:id/contact', '/vehicles/:id/book', '/vehicles/:id/report', '/cars/:make',
    '/dealers/:slug', '/sellers/:id', '/compare', '/finance', '/auctions', '/auctions/:id',
    '/about', '/help', '/terms', '/privacy',
    '/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/unsubscribe', '*',
  ];
  for (const p of PUBLIC) {
    const r = routes.find((x) => x.path === p);
    assert.ok(r, `${p} is missing from the route table`);
    assert.equal(r.guard, null, `${p} should be public but is wrapped in ${r.guard}`);
  }
  assert.equal(guardOf('/seller'), 'RequireSeller');
});

test('every page App.jsx loads exists as a file', () => {
  const files = [...source.matchAll(/import\('\.\/pages\/(\w+)'\)/g)].map((m) => m[1]);
  assert.ok(files.length > 60);
  for (const f of files) assert.ok(existsSync(path.join(root, 'src', 'pages', `${f}.jsx`)), `pages/${f}.jsx is missing`);
});

// =============================================================
// END OF FILE: frontend/tests/routes.test.js
// PROJECT: Rotavo Motors
// =============================================================