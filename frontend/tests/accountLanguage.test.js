// =============================================================
// FILE: frontend/tests/accountLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the saving of the website language on the account: it is sent
//   only for a signed-in person, only as "en" or "sw", only when something
//   changed, a failed save never throws and is retried later, and the
//   sync component is really mounted in main.jsx.
//   Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

// accountLanguage.js imports the axios client; load the source with a stand-in client.
async function load(apiStub, storage) {
  globalThis.window = { sessionStorage: storage };
  const src = read('src/services/accountLanguage.js').replace(/import api from '\.\/api';/, 'const api = globalThis.__api;');
  globalThis.__api = apiStub;
  const url = 'data:text/javascript;base64,' + Buffer.from(src).toString('base64') + '#' + Math.random();
  return import(url);
}

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
}

test('needsSync: only for a signed-in person, a supported language and a change', async () => {
  const { needsSync } = await load({ patch: () => Promise.resolve() }, memoryStorage());
  assert.equal(needsSync(null, 'u1', 'sw'), true);
  assert.equal(needsSync('u1:sw', 'u1', 'sw'), false, 'already saved');
  assert.equal(needsSync('u1:sw', 'u1', 'en'), true, 'language changed');
  assert.equal(needsSync('u1:sw', 'u2', 'sw'), true, 'another person on the same tab');
  assert.equal(needsSync(null, null, 'sw'), false, 'signed out');
  assert.equal(needsSync(null, 'u1', 'fr'), false);
  assert.equal(needsSync(null, 'u1', undefined), false);
});

test('syncAccountLanguage sends only the code, and only once per change', async () => {
  const calls = [];
  const { syncAccountLanguage } = await load({ patch: (url, body) => { calls.push([url, body]); return Promise.resolve(); } }, memoryStorage());
  syncAccountLanguage('u1', 'sw');
  syncAccountLanguage('u1', 'sw');
  syncAccountLanguage('u1', 'en');
  syncAccountLanguage(null, 'en');
  assert.deepEqual(calls, [['/account/language', { language: 'sw' }], ['/account/language', { language: 'en' }]]);
});

test('a failed save does not throw and is retried next time', async () => {
  let fail = true;
  const calls = [];
  const { syncAccountLanguage } = await load({
    patch: (url, body) => { calls.push(body.language); return fail ? Promise.reject(new Error('offline')) : Promise.resolve(); },
  }, memoryStorage());
  assert.doesNotThrow(() => syncAccountLanguage('u1', 'sw'));
  await new Promise((r) => setTimeout(r, 10));
  fail = false;
  syncAccountLanguage('u1', 'sw');
  assert.deepEqual(calls, ['sw', 'sw']);
});

test('blocked storage and a throwing client never break the page', async () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const { syncAccountLanguage } = await load({ patch() { throw new Error('boom'); } }, blocked);
  assert.doesNotThrow(() => syncAccountLanguage('u1', 'sw'));
});

test('the sync component is mounted inside the providers in main.jsx', () => {
  const main = read('src/main.jsx');
  assert.match(main, /<AuthProvider>\s*<LanguageSync \/>/);
  const comp = read('src/components/LanguageSync.jsx');
  assert.match(comp, /syncAccountLanguage\(userId, lang\)/);
});

// =============================================================
// END OF FILE: frontend/tests/accountLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================