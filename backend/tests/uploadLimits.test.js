// =============================================================
// FILE: backend/tests/uploadLimits.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Guards the photo upload door (middleware/upload.js) with real
//   multipart requests against a tiny app that has only that
//   middleware and the normal error handler:
//   - a good small JPEG-typed file gets through, held in memory
//   - a wrong file type, a file over 8 MB, more than 10 files,
//     an extra text field and a wrongly named file field are all
//     refused with a clean 400 and no internal details.
//   No database, no image processing, nothing written to disk.
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const { uploadVehicleImages, MAX_FILES, MAX_FILE_BYTES } = require('../src/middleware/upload');
const errorHandler = require('../src/middleware/errorHandler');

let server;
let base;

test.before(async () => {
  const app = express();
  app.post('/up', uploadVehicleImages, (req, res) => {
    res.json({ files: (req.files || []).map((f) => ({ size: f.size, hasBuffer: Buffer.isBuffer(f.buffer), onDisk: !!f.path })) });
  });
  app.use(errorHandler);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => { server.close(); });

function file(bytes, type = 'image/jpeg', name = 'a.jpg') {
  return new File([new Uint8Array(bytes)], name, { type });
}

async function post(build) {
  const fd = new FormData();
  build(fd);
  const res = await fetch(`${base}/up`, { method: 'POST', body: fd });
  return { status: res.status, body: await res.json() };
}

test('the limits are the documented ones: 8 MB per photo, 10 photos', () => {
  assert.equal(MAX_FILE_BYTES, 8 * 1024 * 1024);
  assert.equal(MAX_FILES, 10);
});

test('a small image of an allowed type is accepted and kept in memory only', async () => {
  const r = await post((fd) => fd.append('images', file(1000)));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.files, [{ size: 1000, hasBuffer: true, onDisk: false }]);
});

test('a file type that is not JPEG, PNG or WebP is refused', async () => {
  for (const [type, name] of [['application/pdf', 'a.pdf'], ['image/svg+xml', 'a.svg'], ['text/html', 'a.html'], ['image/gif', 'a.gif']]) {
    const r = await post((fd) => fd.append('images', file(100, type, name)));
    assert.equal(r.status, 400, `${type} must be refused`);
    assert.match(r.body.error, /JPEG, PNG or WebP/);
  }
});

test('a file over 8 MB is refused', async () => {
  const r = await post((fd) => fd.append('images', file(MAX_FILE_BYTES + 1)));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /too large/i);
});

test('more than 10 files in one request is refused', async () => {
  const r = await post((fd) => { for (let i = 0; i < MAX_FILES + 1; i += 1) fd.append('images', file(100, 'image/jpeg', `p${i}.jpg`)); });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Too many files/);
});

test('an extra text field or a wrongly named file field is refused', async () => {
  const extraField = await post((fd) => { fd.append('images', file(100)); fd.append('note', 'hello'); });
  assert.equal(extraField.status, 400);
  const wrongName = await post((fd) => fd.append('avatar', file(100)));
  assert.equal(wrongName.status, 400);
  assert.match(wrongName.body.error, /Unexpected upload field/);
});

test('refusals never show internal details', async () => {
  const r = await post((fd) => fd.append('avatar', file(100)));
  const text = JSON.stringify(r.body);
  assert.equal(/stack|at Object|node_modules|multer/i.test(text), false);
});

// =============================================================
// END OF FILE: backend/tests/uploadLimits.test.js
// PROJECT: Rotavo Motors
// =============================================================