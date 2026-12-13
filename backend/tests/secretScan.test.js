// =============================================================
// FILE: backend/tests/secretScan.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the committed-secret scanner (npm run check:secrets): it finds
//   real-looking secrets, ignores placeholders and test values, never returns
//   the matched value, and recognises env and skippable files.
//   The fake "secrets" below are built from pieces so this file does not
//   trip the scanner itself.
// =============================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scanText, isEnvFile, shouldSkip } = require('../src/services/secretScan');

const rules = (text, file = 'a.js') => scanText(text, file).map((f) => f.rule);

test('finds private keys, cloud keys and tokens', () => {
  assert.deepEqual(rules('-----BEGIN ' + 'RSA PRIVATE KEY-----'), ['Private key block']);
  assert.deepEqual(rules('key = "AKIA' + 'ABCDEFGHIJKLMNOP"'), ['AWS access key id']);
  assert.deepEqual(rules('t = ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'), ['GitHub token']);
  assert.deepEqual(rules('x = xoxb-' + '1234567890-abcdefghij'), ['Slack token']);
  assert.deepEqual(rules('k = sk_live_' + '4eC39HqLyjWDarjtT1zdp7dc'), ['Live payment key']);
  assert.deepEqual(
    rules('Bearer eyJhbGciOiJIUzI1NiJ9' + '.eyJzdWIiOiIxMjM0NTY3ODkwIn0' + '.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'),
    ['Signed token (JWT)'],
  );
});

test('finds a database address that contains a password', () => {
  const uri = 'mongodb+srv://' + 'rotavo:' + 'Qm7xKp2LzV9t' + '@cluster0.abcde.mongodb.net/app';
  assert.deepEqual(rules(`MONGODB_URI=${uri}`), ['Database address with a password']);
});

test('ignores database addresses without a real password', () => {
  assert.deepEqual(rules('mongodb://localhost:27017/rotavo'), []);
  assert.deepEqual(rules('mongodb+srv://user:<password>@cluster0.mongodb.net/db'), []);
  assert.deepEqual(rules('mongodb://user:${DB_PASSWORD}@host/db'), []);
  assert.deepEqual(rules('mongodb://user:your-password-here@host/db'), []);
});

test('finds secret-looking assignments but not placeholders, words or short values', () => {
  assert.deepEqual(rules('JWT_ACCESS_SECRET=' + 'k8Jd92LmNq0Pz71XvB3tYw5RaE6u'), ['Secret-looking value']);
  assert.deepEqual(rules('const SMTP_PASS = "' + 'Zx81Lm0Qa92Kd73Pw5Vb"'), ['Secret-looking value']);
  assert.deepEqual(rules('JWT_ACCESS_SECRET=your-long-random-secret-here'), []);
  assert.deepEqual(rules('JWT_ACCESS_SECRET=<paste a long random string>'), []);
  assert.deepEqual(rules('SESSION_SECRET=${SESSION_SECRET}'), []);
  assert.deepEqual(rules("process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef0123456789'"), []);
  assert.deepEqual(rules('SMTP_PASS=changeme-changeme-changeme'), []);
  assert.deepEqual(rules('PASSWORD_MIN_LENGTH=10'), []);
  assert.deepEqual(rules('ACCESS_TOKEN_COOKIE=abcdefghijklmnopqrstuvwxyz'), [], 'only letters: looks like a word');
});

test('findings never contain the matched value', () => {
  const secret = 'k8Jd92LmNq0Pz71XvB3tYw5RaE6u';
  const out = scanText(`JWT_ACCESS_SECRET=${secret}\nok line`, 'x.env.js');
  assert.equal(out.length, 1);
  assert.deepEqual(Object.keys(out[0]).sort(), ['file', 'line', 'rule']);
  assert.equal(JSON.stringify(out).includes(secret), false);
  assert.equal(out[0].line, 1);
});

test('reports the right line number and one finding per line', () => {
  const text = ['line one', 'line two', 'a = "AKIA' + 'ABCDEFGHIJKLMNOP" // PASSWORD=' + 'k8Jd92LmNq0Pz71XvB3tYw5RaE6u'].join('\n');
  const out = scanText(text, 'b.js');
  assert.equal(out.length, 1);
  assert.equal(out[0].line, 3);
});

test('skips very long lines and handles empty input', () => {
  assert.deepEqual(scanText('', 'a.js'), []);
  assert.deepEqual(scanText(undefined, 'a.js'), []);
  assert.deepEqual(scanText('x'.repeat(2500) + ' AKIA' + 'ABCDEFGHIJKLMNOP', 'min.js'), []);
});

test('a tracked .env file is itself a finding, an example file is not', () => {
  assert.equal(isEnvFile('.env'), true);
  assert.equal(isEnvFile('backend/.env.production'), true);
  assert.equal(isEnvFile('.env.old'), true);
  assert.equal(isEnvFile('.env.example'), false);
  assert.equal(isEnvFile('frontend/.env.sample'), false);
  assert.equal(isEnvFile('src/environment.js'), false);
  assert.deepEqual(rules('PORT=5000', '.env'), ['Environment file tracked in the repository']);
  assert.deepEqual(rules('PORT=5000', '.env.example'), []);
});

test('skips binaries, lock files and build output', () => {
  assert.equal(shouldSkip('frontend/public/icon-512.png'), true);
  assert.equal(shouldSkip('backend/package-lock.json'), true);
  assert.equal(shouldSkip('frontend/node_modules/x/index.js'), true);
  assert.equal(shouldSkip('frontend/dist/assets/index.js'), true);
  assert.equal(shouldSkip('backend/backups/rotavo.ndjson.gz'), true);
  assert.equal(shouldSkip('backend/src/app.js'), false);
  assert.equal(shouldSkip('README.md'), false);
});

// =============================================================
// END OF FILE: backend/tests/secretScan.test.js
// PROJECT: Rotavo Motors
// =============================================================