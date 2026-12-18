// =============================================================
// FILE: frontend/tests/reportCrash.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards what the website tells the server about a crash: only a
//   short name, message and clean path; and the error boundary really
//   calls the reporter. Run: cd frontend && npm test
// =============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');

// reportCrash.js imports the axios client, which needs a browser; test the pure
// part by loading the source with the import replaced.
async function loadBuild() {
  const src = read('src/services/reportCrash.js').replace(/import api from '\.\/api';/, 'const api = { post: () => Promise.resolve() };');
  const url = 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
  return import(url);
}

test('the report holds only name, message and path', async () => {
  const { buildReport } = await loadBuild();
  const r = buildReport({ name: 'TypeError', message: 'x'.repeat(500), stack: 'secret stack', extra: 1 }, '/cars?q=a#b');
  assert.deepEqual(Object.keys(r).sort(), ['message', 'name', 'path']);
  assert.equal(r.message.length, 200);
  assert.equal(r.path, '/cars');
  assert.ok(!JSON.stringify(r).includes('secret stack'));
});

test('odd errors do not throw', async () => {
  const { buildReport } = await loadBuild();
  for (const e of [undefined, null, 'text', 5, { name: 3, message: {} }]) {
    const r = buildReport(e, undefined);
    assert.equal(typeof r.name, 'string');
    assert.equal(typeof r.message, 'string');
    assert.equal(r.path, '');
  }
});

test('at most 3 reports per page load, and a failing send is ignored', async () => {
  let calls = 0;
  const src = read('src/services/reportCrash.js').replace(
    /import api from '\.\/api';/,
    'const api = { post: () => { globalThis.__calls += 1; return Promise.reject(new Error("offline")); } };',
  );
  globalThis.__calls = 0;
  const mod = await import('data:text/javascript;base64,' + Buffer.from(src + '\n//unique').toString('base64'));
  for (let i = 0; i < 10; i += 1) mod.reportCrash(new Error('x'), '/');
  await new Promise((r) => setTimeout(r, 10));
  calls = globalThis.__calls;
  assert.equal(calls, 3);
});

test('the error boundary calls the reporter with the path only', () => {
  const src = read('src/components/ErrorBoundary.jsx');
  assert.match(src, /import \{ reportCrash \} from '\.\.\/services\/reportCrash'/);
  assert.match(src, /reportCrash\(error, window\.location\.pathname\)/);
  assert.ok(!/window\.location\.(search|href|hash)/.test(src));
});

// =============================================================
// END OF FILE: frontend/tests/reportCrash.test.js
// PROJECT: Rotavo Motors
// =============================================================