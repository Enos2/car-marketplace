// =============================================================
// FILE: backend/tests/accountTeamErase.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks that closing an account also erases the newer private data (saved
//   quick replies and team links as dealer or member), and that the data
//   export includes the user's own quick replies and team links, but only a
//   COUNT of a dealer's team members (their emails belong to other people).
//   Database calls are replaced by stand-ins, so no database is needed.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../src/models/User');
const SellerProfile = require('../src/models/SellerProfile');
const Vehicle = require('../src/models/Vehicle');
const Favorite = require('../src/models/Favorite');
const SavedSearch = require('../src/models/SavedSearch');
const Inquiry = require('../src/models/Inquiry');
const Viewing = require('../src/models/Viewing');
const Auction = require('../src/models/Auction');
const Bid = require('../src/models/Bid');
const Notification = require('../src/models/Notification');
const Message = require('../src/models/Message');
const Block = require('../src/models/Block');
const Review = require('../src/models/Review');
const OneTimeToken = require('../src/models/OneTimeToken');
const AuditLog = require('../src/models/AuditLog');
const ReplyTemplate = require('../src/models/ReplyTemplate');
const TeamMember = require('../src/models/TeamMember');
const sessions = require('../src/services/sessionService');
const { exportMyData, deleteMyAccount } = require('../src/controllers/accountController');

const ME = 'a'.repeat(24);

function chain(rows) {
  const c = {
    select: () => c, sort: () => c, limit: () => c, setOptions: () => c,
    lean: async () => rows, then: (res, rej) => Promise.resolve(rows).then(res, rej),
  };
  return c;
}

function stubAll(calls) {
  const restore = [];
  const put = (obj, name, fn) => { restore.push([obj, name, obj[name]]); obj[name] = fn; };
  const rec = (label) => async (filter) => { calls.push([label, filter]); return {}; };

  const doc = {
    _id: ME, role: 'seller', mfa: {}, status: 'active', name: 'Amina', email: 'a@x.com',
    verifyPassword: async () => true, set() {}, save: async () => {},
  };
  put(User, 'findById', () => ({ select: async () => doc, lean: async () => ({ _id: ME, name: 'Amina', email: 'a@x.com', role: 'seller' }) }));
  for (const [label, M] of [['Favorite', Favorite], ['SavedSearch', SavedSearch], ['Notification', Notification], ['OneTimeToken', OneTimeToken],
    ['SellerProfile', SellerProfile], ['Review', Review], ['Block', Block], ['ReplyTemplate', ReplyTemplate], ['TeamMember', TeamMember]]) {
    put(M, 'deleteMany', rec(`${label}.deleteMany`));
  }
  for (const [label, M] of [['Inquiry', Inquiry], ['Message', Message], ['Viewing', Viewing], ['Vehicle', Vehicle]]) {
    put(M, 'updateMany', rec(`${label}.updateMany`));
  }
  put(Auction, 'exists', async () => null);
  put(Viewing, 'exists', async () => null);
  put(Vehicle, 'find', () => chain([]));
  put(AuditLog, 'create', async () => ({}));
  put(sessions, 'revokeAllForUser', async () => {});
  return () => restore.reverse().forEach(([o, n, f]) => { o[n] = f; });
}

test('closing an account erases quick replies and every team link (as dealer and as member)', async () => {
  const calls = [];
  const restore = stubAll(calls);
  try {
    const res = {
      cookie() { return this; }, clearCookie() { return this; }, setHeader() {}, set() { return this; }, json: (b) => { res.body = b; },
    };
    await new Promise((resolve, reject) => {
      const done = () => resolve();
      res.json = (b) => { res.body = b; done(); };
      deleteMyAccount({ userId: ME, user: { role: 'seller' }, body: { password: 'x', confirm: 'DELETE' }, ip: '', get: () => '', auth: {} }, res, reject);
    });
    assert.deepEqual(res.body, { ok: true });
    const reply = calls.find(([l]) => l === 'ReplyTemplate.deleteMany');
    assert.deepEqual(reply[1], { owner: ME });
    const team = calls.find(([l]) => l === 'TeamMember.deleteMany');
    assert.deepEqual(team[1], { $or: [{ owner: ME }, { member: ME }] });
  } finally {
    restore();
  }
});

test('the data export includes my quick replies and team links, and only a COUNT of my team', async () => {
  const saved = [];
  const put = (obj, name, fn) => { saved.push([obj, name, obj[name]]); obj[name] = fn; };
  put(User, 'findById', () => ({ lean: async () => ({ _id: ME, name: 'Amina', email: 'a@x.com', role: 'seller', mfa: {} }) }));
  put(SellerProfile, 'findOne', () => chain(null));
  put(Vehicle, 'find', () => chain([]));
  for (const M of [Favorite, SavedSearch, Viewing, Bid, Notification, Message, AuditLog, Inquiry]) put(M, 'find', () => chain([]));
  put(Inquiry, 'countDocuments', async () => 0);
  put(Viewing, 'countDocuments', async () => 0);
  put(ReplyTemplate, 'find', () => chain([{ title: 'Available', body: 'Yes, still available.' }]));
  put(TeamMember, 'find', () => chain([{ owner: 'd'.repeat(24), status: 'active' }]));
  put(TeamMember, 'countDocuments', async (f) => { assert.equal(f.owner, ME); return 3; });
  put(AuditLog, 'create', async () => ({}));
  try {
    const out = await new Promise((resolve, reject) => {
      const res = { setHeader() {}, json: resolve };
      exportMyData({ userId: ME, user: { role: 'seller' }, ip: '', get: () => '' }, res, reject);
    });
    assert.equal(out.quickReplies[0].title, 'Available');
    assert.equal(out.teamMemberships[0].status, 'active');
    assert.equal(out.teamMembersCount, 3);
    assert.ok(!JSON.stringify(out).includes('invitedEmail'));
  } finally {
    saved.reverse().forEach(([o, n, f]) => { o[n] = f; });
  }
});

// =============================================================
// END OF FILE: backend/tests/accountTeamErase.test.js
// PROJECT: Rotavo Motors
// =============================================================