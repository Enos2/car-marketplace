// =============================================================
// FILE: backend/tests/accountActivity.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "recent activity" list shows only fixed labels, a device and a
//   shortened address, and only for the caller's own account.
// =============================================================

'use strict';

require('./helpers/testEnv');
const test = require('node:test');
const assert = require('node:assert/strict');
const { EVENTS, ACTIONS, LIMIT, buildActivity } = require('../src/services/accountActivity');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

test('maps an event to a label, device and shortened address only', () => {
  const [a] = buildActivity([
    { action: 'auth.login.success', createdAt: new Date('2026-12-01T10:00:00Z'), ip: '41.80.12.34', userAgent: UA,
      metadata: { secret: 'x' }, actor: 'abc', _id: 'row1', targetId: 'zzz' },
  ]);
  assert.deepEqual(Object.keys(a).sort(), ['address', 'at', 'attention', 'device', 'label']);
  assert.equal(a.label, 'Signed in');
  assert.equal(a.device, 'Chrome on Windows');
  assert.equal(a.address, '41.80.x.x');
  assert.equal(a.attention, false);
});

test('events the person did not cause are marked for attention', () => {
  const rows = ['auth.login.failed', 'auth.mfa.failed', 'auth.login.locked', 'auth.refresh.reuse_detected']
    .map((action) => ({ action, createdAt: new Date(), ip: '', userAgent: '' }));
  for (const r of buildActivity(rows)) assert.equal(r.attention, true, r.label);
});

test('unknown actions (admin or business events) are dropped', () => {
  const out = buildActivity([
    { action: 'vehicle.approve', createdAt: new Date() },
    { action: 'admin.user.suspend', createdAt: new Date() },
    { action: 'auth.password.changed', createdAt: new Date() },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].label, 'Password changed');
});

test('caps the list and tolerates bad input', () => {
  const rows = Array.from({ length: 100 }, () => ({ action: 'auth.login.success', createdAt: new Date() }));
  assert.equal(buildActivity(rows).length, LIMIT);
  assert.deepEqual(buildActivity(null), []);
  assert.deepEqual(buildActivity([null, {}]), []);
});

test('every listed action has a label and ACTIONS matches EVENTS', () => {
  assert.deepEqual([...ACTIONS].sort(), Object.keys(EVENTS).sort());
  for (const e of Object.values(EVENTS)) assert.ok(e.label.length > 5);
});

test('the controller reads only the caller\'s own events', async () => {
  const AuditLog = require('../src/models/AuditLog');
  let seen;
  const orig = AuditLog.find;
  AuditLog.find = (q) => {
    seen = q;
    const chain = { sort: () => chain, limit: () => chain, select: () => chain, lean: async () => [] };
    return chain;
  };
  try {
    const { listMyActivity } = require('../src/controllers/accountActivityController');
    let body;
    await listMyActivity({ userId: 'me-123', query: { actor: 'someone-else' }, body: {} }, { json: (b) => { body = b; } }, (e) => { throw e; });
    assert.equal(seen.actor, 'me-123');
    assert.deepEqual(seen.action.$in, ACTIONS);
    assert.deepEqual(body, { data: [] });
  } finally {
    AuditLog.find = orig;
  }
});

test('the route needs sign-in', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'src', 'routes', 'authRoutes.js'), 'utf8');
  assert.match(src, /router\.get\('\/activity', requireAuth,/);
});

// =============================================================
// END OF FILE: backend/tests/accountActivity.test.js
// PROJECT: Rotavo Motors
// =============================================================