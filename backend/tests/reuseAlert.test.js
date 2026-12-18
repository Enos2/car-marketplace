// =============================================================
// FILE: backend/tests/reuseAlert.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   When an old (already rotated) sign-in token is replayed, the
//   session is ended AND the owner is told by email and in the app,
//   once per session. The alert names the device and a shortened
//   address and carries no token, id or secret. A replay inside the
//   10-second grace window (two tabs) alerts nobody. The database is
//   replaced by stand-ins. Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const emails = [];
const notes = [];
function stub(rel, exportsObj) {
  const id = require.resolve(path.join('..', 'src', rel));
  require.cache[id] = { id, filename: id, loaded: true, exports: exportsObj };
}
stub('services/emailService.js', { buttonEmail: async (p) => { emails.push(p); }, send: async () => ({}), smtpConfigured: () => false, listUnsubscribeHeaders: () => ({}) });
stub('services/notificationService.js', { notify: (...a) => { notes.push(a); } });

const RefreshToken = require('../src/models/RefreshToken');
const AuditLog = require('../src/models/AuditLog');
const User = require('../src/models/User');
const alerts = require('../src/services/signInAlertService');
const sessions = require('../src/services/sessionService');

const OWNER = '64b7f0c2a1d3e4f5a6b7c8d9';

function fake({ revokedAgoMs, liveTokensLeft }) {
  const audits = [];
  RefreshToken.findOneAndUpdate = async () => null; // the presented token is no longer live
  RefreshToken.findOne = () => ({
    lean: async () => ({ user: OWNER, family: 'fam-1', revokedReason: 'rotated', revokedAt: new Date(Date.now() - revokedAgoMs) }),
  });
  RefreshToken.updateMany = async () => ({ modifiedCount: liveTokensLeft });
  AuditLog.create = async (row) => { audits.push(row); };
  User.findById = () => ({ select: async () => ({ _id: OWNER, email: 'owner@example.com', name: 'Owner' }) });
  return audits;
}

async function replay() {
  const req = { cookies: { rm_refresh: 'old-raw-token-value' }, ip: '41.90.12.34', get: () => 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36' };
  const res = { clearCookie() {}, cookie() {} };
  try {
    await sessions.rotateSession({ req, res });
  } catch (err) {
    return err;
  }
  return null;
}

test('a replayed token ends the session and alerts the owner once', async () => {
  emails.length = 0; notes.length = 0;
  const audits = fake({ revokedAgoMs: 60_000, liveTokensLeft: 1 });
  const err = await replay();
  assert.equal(err.code, 'SESSION_REVOKED');
  assert.equal(audits.length, 1);
  assert.equal(emails.length, 1);
  assert.equal(notes.length, 1);
  assert.equal(emails[0].to, 'owner@example.com');
  assert.match(emails[0].heading, /ended for safety/);
  assert.match(emails[0].paragraphs[0], /Chrome on Windows/);
  assert.match(emails[0].paragraphs[0], /41\.90\.x\.x/);
  assert.equal(notes[0][1].type, 'security.alert');
});

test('replaying again after the session is already ended sends nothing more', async () => {
  emails.length = 0; notes.length = 0;
  fake({ revokedAgoMs: 60_000, liveTokensLeft: 0 });
  await replay();
  assert.equal(emails.length, 0);
  assert.equal(notes.length, 0);
});

test('a quick second use inside the grace window (two tabs) alerts nobody', async () => {
  emails.length = 0; notes.length = 0;
  const audits = fake({ revokedAgoMs: 1_000, liveTokensLeft: 1 });
  const err = await replay();
  assert.equal(err.code, 'REFRESH_RACE');
  assert.equal(audits.length, 0);
  assert.equal(emails.length, 0);
});

test('the alert text holds no token, id or full address', async () => {
  emails.length = 0; notes.length = 0;
  fake({ revokedAgoMs: 60_000, liveTokensLeft: 1 });
  await replay();
  const text = JSON.stringify([emails, notes]);
  assert.ok(!text.includes('old-raw-token-value'));
  assert.ok(!text.includes('fam-1'));
  assert.ok(!text.includes('41.90.12.34'));
});

test('a failing mail or notification cannot break the answer', async () => {
  const bad = { user: { _id: 'u', email: 'x' }, userAgent: '', ip: '', appName: 'A', sendEmail: () => { throw new Error('smtp'); }, notify: () => Promise.reject(new Error('x')) };
  assert.doesNotThrow(() => alerts.sendReuseAlert(bad));
  User.findById = () => { throw new Error('db down'); };
  RefreshToken.findOneAndUpdate = async () => null;
  RefreshToken.findOne = () => ({ lean: async () => ({ user: OWNER, family: 'f', revokedReason: 'rotated', revokedAt: new Date(Date.now() - 60_000) }) });
  RefreshToken.updateMany = async () => ({ modifiedCount: 1 });
  AuditLog.create = async () => {};
  const err = await replay();
  assert.equal(err.code, 'SESSION_REVOKED', 'the user still gets the normal "session ended" answer');
});

// =============================================================
// END OF FILE: backend/tests/reuseAlert.test.js
// PROJECT: Rotavo Motors
// =============================================================