// =============================================================
// FILE: backend/tests/replyTemplates.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks seller quick replies: the text rules, the controller (with
//   stand-in database calls: owner only, at most 20) and that the routes
//   need a signed-in seller.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');

const ReplyTemplate = require('../src/models/ReplyTemplate');
const { cleanTemplate, MAX_TEMPLATES } = require('../src/services/replyTemplateService');
const controller = require('../src/controllers/replyTemplateController');

const ME = 'a'.repeat(24);
const THEIRS = 'b'.repeat(24);
const ID = 'c'.repeat(24);

function call(handler, req) {
  return new Promise((resolve, reject) => {
    const res = { status() { return this; }, json: resolve };
    handler(req, res, reject);
  });
}

test('cleanTemplate: tidy title on one line, body keeps its line breaks', () => {
  const out = cleanTemplate({ title: '  Still\tavailable \n', body: ' Yes, it is.\nCome Saturday.\u0000 ' });
  assert.equal(out.title, 'Still available');
  assert.equal(out.body, 'Yes, it is.\nCome Saturday.');
});

test('cleanTemplate: empty, missing, non-text and over-long values are 400', () => {
  const bad = [
    {}, null, { title: '', body: 'x' }, { title: 'x', body: '   ' }, { title: 5, body: 'x' },
    { title: 'x', body: { $ne: 1 } }, { title: 'x'.repeat(41), body: 'x' }, { title: 'x', body: 'y'.repeat(1001) },
  ];
  for (const input of bad) assert.throws(() => cleanTemplate(input), (e) => e.status === 400, JSON.stringify(input));
});

test('create: saves under the signed-in seller and only returns id, title and body', async () => {
  const saved = { c: ReplyTemplate.countDocuments, k: ReplyTemplate.create };
  let stored = null;
  ReplyTemplate.countDocuments = async () => 3;
  ReplyTemplate.create = async (doc) => { stored = doc; return { _id: ID, ...doc, owner: doc.owner, createdAt: 1 }; };
  try {
    const out = await call(controller.createTemplate, { userId: ME, body: { title: 'Hello', body: 'Still available', owner: THEIRS } });
    assert.equal(String(stored.owner), ME);
    assert.deepEqual(out.data, { id: ID, title: 'Hello', body: 'Still available' });
  } finally { ReplyTemplate.countDocuments = saved.c; ReplyTemplate.create = saved.k; }
});

test('create: the 21st reply is refused', async () => {
  const saved = ReplyTemplate.countDocuments;
  ReplyTemplate.countDocuments = async () => MAX_TEMPLATES;
  try {
    await assert.rejects(() => call(controller.createTemplate, { userId: ME, body: { title: 'a', body: 'b' } }), (e) => e.status === 400);
  } finally { ReplyTemplate.countDocuments = saved; }
});

test('list: only the owner is queried', async () => {
  const saved = ReplyTemplate.find;
  let filter = null;
  ReplyTemplate.find = (f) => { filter = f; return { sort: () => ({ limit: () => ({ lean: async () => [{ _id: ID, title: 'a', body: 'b', owner: ME }] }) }) }; };
  try {
    const out = await call(controller.listTemplates, { userId: ME });
    assert.deepEqual(filter, { owner: ME });
    assert.deepEqual(out.data, [{ id: ID, title: 'a', body: 'b' }]);
    assert.equal(out.limit, MAX_TEMPLATES);
  } finally { ReplyTemplate.find = saved; }
});

test('delete: removes only your own; someone else’s id is 404', async () => {
  const saved = ReplyTemplate.findOneAndDelete;
  let filter = null;
  ReplyTemplate.findOneAndDelete = async (f) => { filter = f; return f.owner === ME ? { _id: ID } : null; };
  try {
    const ok = await call(controller.deleteTemplate, { userId: ME, params: { id: ID } });
    assert.equal(ok.ok, true);
    assert.deepEqual(filter, { _id: ID, owner: ME });
    await assert.rejects(() => call(controller.deleteTemplate, { userId: THEIRS, params: { id: ID } }), (e) => e.status === 404);
  } finally { ReplyTemplate.findOneAndDelete = saved; }
});

test('quick reply routes need a sign-in (CSRF first for writes)', async () => {
  const app = require('../src/app');
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/messages/templates`;
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await fetch(base, { method: 'POST' })).status, 403);
    assert.equal((await fetch(`${base}/${ID}`, { method: 'DELETE' })).status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================
// END OF FILE: backend/tests/replyTemplates.test.js
// PROJECT: Rotavo Motors
// =============================================================