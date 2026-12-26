// =============================================================
// FILE: backend/tests/notificationsDoc.test.js
// PURPOSE: docs/NOTIFICATIONS.md must list every notification type and
//          agree with the code on which ones a user can switch off.
// PROJECT: Rotavo Motors
// =============================================================
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('./helpers/testEnv');
const Notification = require('../src/models/Notification');
const { MUTABLE_TYPES } = require('../src/services/notificationPrefsService');

const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'NOTIFICATIONS.md'), 'utf8');
const rows = new Map();
for (const m of doc.matchAll(/^\|\s*`([\w.]+)`\s*\|.*\|\s*(Yes|No)\s*\|\s*$/gm)) rows.set(m[1], m[2]);

test('every notification type is listed in the document', () => {
  const missing = Notification.TYPES.filter((t) => !rows.has(t));
  assert.deepEqual(missing, []);
});

test('the document lists no type that does not exist', () => {
  const extra = [...rows.keys()].filter((t) => !Notification.TYPES.includes(t));
  assert.deepEqual(extra, []);
});

test('the "Can be switched off" column matches the code', () => {
  const wrong = [...rows].filter(([t, v]) => (v === 'Yes') !== MUTABLE_TYPES.includes(t)).map(([t]) => t);
  assert.deepEqual(wrong, []);
});

test('security and account notices are never switchable', () => {
  for (const t of ['security.alert', 'system', 'listing.approved', 'verification.revoked']) {
    assert.equal(MUTABLE_TYPES.includes(t), false, t);
  }
});

// =============================================================
// END OF FILE: backend/tests/notificationsDoc.test.js
// PROJECT: Rotavo Motors
// =============================================================