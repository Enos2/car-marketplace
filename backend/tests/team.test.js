// =============================================================
// FILE: backend/tests/team.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks dealer team accounts: who may manage a listing, how a
//   dealer is chosen, the invite / accept / remove rules (using
//   stand-in database calls) and that the routes need a sign-in.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const TeamMember = require('../src/models/TeamMember');
const team = require('../src/services/teamService');
const controller = require('../src/controllers/teamController');
const User = require('../src/models/User');
const Notification = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const { sha256Hex } = require('../src/utils/crypto');

// No database here: stand-ins for the audit trail and the notification lookups.
AuditLog.create = async () => ({});
Notification.create = async () => ({});
User.findById = () => ({ select: () => ({ lean: async () => ({}) }) });

const OWNER = 'a'.repeat(24);
const STAFF = 'b'.repeat(24);
const OTHER = 'c'.repeat(24);

function call(handler, req) {
  return new Promise((resolve, reject) => {
    handler(req, { json: resolve, status() { return this; } , set() {} }, reject);
  });
}
function callStatus(handler, req) {
  return new Promise((resolve, reject) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); } };
    handler(req, res, reject);
  });
}

async function withMembers(exists, fn) {
  const saved = TeamMember.exists;
  TeamMember.exists = async (q) => exists(q);
  try { return await fn(); } finally { TeamMember.exists = saved; }
}

test('canManage: owner, admin and active staff may; others may not', async () => {
  const vehicle = { seller: OWNER };
  await withMembers(async (q) => (q.member === STAFF && q.owner === OWNER && q.status === 'active' ? { _id: 1 } : null), async () => {
    assert.equal(await team.canManage(vehicle, { userId: OWNER, user: { role: 'seller' } }), true);
    assert.equal(await team.canManage(vehicle, { userId: OTHER, user: { role: 'admin' } }), true);
    assert.equal(await team.canManage(vehicle, { userId: STAFF, user: { role: 'seller' } }), true);
    assert.equal(await team.canManage(vehicle, { userId: OTHER, user: { role: 'seller' } }), false);
  });
});

test('resolveDealer: yourself by default, staff only for their own dealer', async () => {
  await withMembers(async (q) => (q.owner === OWNER ? { _id: 1 } : null), async () => {
    const req = { userId: STAFF };
    assert.equal(await team.resolveDealer(req, undefined), STAFF);
    assert.equal(await team.resolveDealer(req, STAFF), STAFF);
    assert.equal(await team.resolveDealer(req, OWNER), OWNER);
    await assert.rejects(() => team.resolveDealer(req, OTHER), (e) => e.status === 403);
    await assert.rejects(() => team.resolveDealer(req, 'nope'), (e) => e.status === 400);
  });
});

test('invite rejects a bad address, your own address and a full team', async () => {
  const req = (email) => ({ userId: OWNER, user: { email: 'boss@example.com', name: 'Boss' }, body: { email }, ip: '' });
  await assert.rejects(() => call(controller.invite, req('not-an-email')), (e) => e.status === 400);
  await assert.rejects(() => call(controller.invite, req('Boss@Example.com')), (e) => e.status === 400);

  const saved = { c: TeamMember.countDocuments, f: TeamMember.findOne };
  TeamMember.countDocuments = async () => team.MAX_MEMBERS;
  TeamMember.findOne = async () => null;
  try {
    await assert.rejects(() => call(controller.invite, req('new@example.com')), (e) => e.status === 400);
  } finally { TeamMember.countDocuments = saved.c; TeamMember.findOne = saved.f; }
});

test('invite refuses someone already on the team', async () => {
  const saved = { c: TeamMember.countDocuments, f: TeamMember.findOne };
  TeamMember.countDocuments = async () => 1;
  TeamMember.findOne = async () => ({ status: 'active' });
  try {
    await assert.rejects(
      () => call(controller.invite, { userId: OWNER, user: { email: 'boss@example.com' }, body: { email: 'a@b.co' }, ip: '' }),
      (e) => e.status === 400
    );
  } finally { TeamMember.countDocuments = saved.c; TeamMember.findOne = saved.f; }
});

test('accept needs a matching email and a valid token', async () => {
  const raw = 'x'.repeat(43);
  const saved = { f: TeamMember.findOne, u: TeamMember.findOneAndUpdate };
  let looked = null;
  TeamMember.findOne = async (q) => { looked = q; return { _id: 'm1', owner: OWNER, invitedEmail: 'staff@example.com' }; };
  TeamMember.findOneAndUpdate = async () => ({ _id: 'm1', owner: OWNER, invitedEmail: 'staff@example.com', status: 'active' });
  try {
    await assert.rejects(() => call(controller.accept, { userId: STAFF, user: { email: 'other@example.com' }, body: { token: raw } }), (e) => e.status === 400);
    await assert.rejects(() => call(controller.accept, { userId: STAFF, user: { email: 'staff@example.com' }, body: { token: 'short' } }), (e) => e.status === 400);
    await assert.rejects(() => call(controller.accept, { userId: OWNER, user: { email: 'staff@example.com' }, body: { token: raw } }), (e) => e.status === 400);
    const out = await call(controller.accept, { userId: STAFF, user: { email: 'Staff@Example.com', name: 'S' }, body: { token: raw }, ip: '' });
    assert.equal(out.data.status, 'active');
    assert.equal(looked.tokenHash, sha256Hex(raw));
    assert.equal(looked.status, 'invited');
  } finally { TeamMember.findOne = saved.f; TeamMember.findOneAndUpdate = saved.u; }
});

test('accept is refused when the invite is unknown or expired', async () => {
  const saved = TeamMember.findOne;
  TeamMember.findOne = async () => null;
  try {
    await assert.rejects(() => call(controller.accept, { userId: STAFF, user: { email: 'a@b.co' }, body: { token: 'y'.repeat(43) } }), (e) => e.status === 400);
  } finally { TeamMember.findOne = saved; }
});

test('remove: owner or the member can; strangers get 404', async () => {
  const saved = { f: TeamMember.findById, u: TeamMember.findOneAndUpdate };
  TeamMember.findById = async () => ({ _id: 'm1', owner: OWNER, member: STAFF, status: 'active' });
  TeamMember.findOneAndUpdate = async () => ({ _id: 'm1', status: 'removed', invitedEmail: 'x@y.co' });
  try {
    const mine = await call(controller.remove, { userId: OWNER, params: { id: 'm1' }, ip: '' });
    assert.equal(mine.data.status, 'removed');
    const self = await call(controller.remove, { userId: STAFF, params: { id: 'm1' }, ip: '' });
    assert.equal(self.data.status, 'removed');
    await assert.rejects(() => call(controller.remove, { userId: OTHER, params: { id: 'm1' }, ip: '' }), (e) => e.status === 404);
  } finally { TeamMember.findById = saved.f; TeamMember.findOneAndUpdate = saved.u; }
});

test('the public shape never carries the token hash', () => {
  const out = controller._internal.toPublic({ _id: 'm1', invitedEmail: 'a@b.co', status: 'invited', tokenHash: 'secret', owner: OWNER });
  assert.equal('tokenHash' in out, false);
  assert.equal('owner' in out, false);
});

test('team routes need a sign-in', async () => {
  const app = require('../src/app');
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/team`;
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(`${base}/memberships`)).status, 401);
  } finally { server.close(); }
});

// =============================================================
// END OF FILE: backend/tests/team.test.js
// PROJECT: Rotavo Motors
// =============================================================
