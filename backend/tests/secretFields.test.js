// =============================================================
// FILE: backend/tests/secretFields.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the database fields that hold secrets. Every field of every
//   model whose name looks secret (hash, secret, token, password, enc,
//   key) must either be excluded from queries by default (select: false)
//   or be on the reviewed list below with the reason it is safe. A new
//   secret-looking field therefore fails this test until a person decides
//   how it is protected. Also checks that a user converted to JSON never
//   carries the password hash, lockout counters, token version or any
//   two-factor secret.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const User = require('../src/models/User');

const LOOKS_SECRET = /(hash|secret|token|password|enc$|key)/i;

// "Model.path": why it may be returned by a query.
const REVIEWED = {
  'Bid.meta.ipHash': 'one-way hash; bid responses are built field by field',
  'Inquiry.meta.ipHash': 'one-way hash; removed for sellers by forSeller()',
  'OneTimeToken.tokenHash': 'hash only; the collection is never sent to a browser',
  'RefreshToken.tokenHash': 'hash only; the collection is never sent to a browser',
  'User.tokenVersion': 'removed by User.toJSON and by the explicit user views',
  'User.passwordChangedAt': 'a date, not a secret',
  'ViewMark.key': 'a one-way view counter key; never sent to a browser',
  'Viewing.slotKeys': 'removed for buyers and sellers by viewingView',
};

function modelFiles() {
  const dir = path.join(__dirname, '..', 'src', 'models');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
}

test('every secret-looking model field is hidden by default or reviewed', () => {
  const problems = [];
  for (const file of modelFiles()) {
    const model = require(path.join('..', 'src', 'models', file));
    if (!model || !model.schema) continue;
    for (const [p, type] of Object.entries(model.schema.paths)) {
      if (!LOOKS_SECRET.test(p)) continue;
      const id = `${model.modelName}.${p}`;
      if (type.options.select === false) continue;
      if (REVIEWED[id]) continue;
      problems.push(id);
    }
  }
  assert.deepEqual(problems, [], `Hide these with select: false, or review and list them: ${problems.join(', ')}`);
});

test('the reviewed list has no stale entries', () => {
  const real = new Set();
  for (const file of modelFiles()) {
    const model = require(path.join('..', 'src', 'models', file));
    if (model && model.schema) for (const p of Object.keys(model.schema.paths)) real.add(`${model.modelName}.${p}`);
  }
  const stale = Object.keys(REVIEWED).filter((id) => !real.has(id));
  assert.deepEqual(stale, []);
});

test('user JSON never carries the password hash, lockout data, token version or two-factor secrets', () => {
  const user = new User({
    name: 'Jane', email: 'jane@example.com', passwordHash: 'HASH',
    failedLoginAttempts: 3, lockedUntil: new Date(), tokenVersion: 7,
    mfa: { enabled: true, secretEnc: 'SECRETENC', pendingSecretEnc: 'PENDING', backupCodeHashes: ['BACKUP'], lastUsedStep: 55 },
  });
  const text = JSON.stringify(user.toJSON());
  for (const secret of ['HASH', 'SECRETENC', 'PENDING', 'BACKUP', 'failedLoginAttempts', 'lockedUntil', 'tokenVersion', 'lastUsedStep']) {
    assert.equal(text.includes(secret), false, secret);
  }
  assert.deepEqual(user.toJSON().mfa, { enabled: true });
});

// =============================================================
// END OF FILE: backend/tests/secretFields.test.js
// PROJECT: Rotavo Motors
// =============================================================