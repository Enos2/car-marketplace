// =============================================================
// FILE: backend/tests/imageService.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tests the upload safety checks in services/imageService.js:
//   real-format detection from bytes (not from the file name or
//   MIME type), size limits, minimum dimensions, EXIF stripping,
//   fingerprints, and the path-traversal guard on delete.
//
//   Photos are written to a temporary folder that is removed after.
//
// Run:  cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const sharp = require('sharp');
const imageService = require('../src/services/imageService');

async function makeImage(format, width = 800, height = 600, extra = {}) {
  let img = sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } },
  });
  if (format === 'jpeg') img = img.jpeg(extra);
  if (format === 'png') img = img.png();
  if (format === 'webp') img = img.webp();
  return img.toBuffer();
}

const stored = [];
test.after(() => {
  for (const key of stored) {
    fs.rmSync(`${imageService.UPLOAD_ROOT}/${key}`, { force: true });
    fs.rmSync(`${imageService.UPLOAD_ROOT}/${key.replace('.webp', '_thumb.webp')}`, { force: true });
  }
});

test('detectImageFormat reads the real signature', async () => {
  assert.equal(imageService.detectImageFormat(await makeImage('jpeg')), 'jpeg');
  assert.equal(imageService.detectImageFormat(await makeImage('png')), 'png');
  assert.equal(imageService.detectImageFormat(await makeImage('webp')), 'webp');
  assert.equal(imageService.detectImageFormat(Buffer.from('<?php echo 1; ?> padding padding')), null);
  assert.equal(imageService.detectImageFormat(Buffer.from('GIF89a......padding')), null);
  assert.equal(imageService.detectImageFormat(Buffer.alloc(4)), null);
});

test('accepts a valid JPEG, re-encodes to WebP and returns fingerprints', async () => {
  const out = await imageService.processVehicleImage(await makeImage('jpeg'));
  stored.push(out.storageKey);
  assert.match(out.storageKey, /^vehicles\/\d{4}\/\d{2}\/[a-f0-9]{32}\.webp$/);
  assert.equal(out.mimeType, 'image/webp');
  assert.equal(out.sha256.length, 64);
  assert.equal(out.phash.length, 16);
  assert.ok(fs.existsSync(`${imageService.UPLOAD_ROOT}/${out.storageKey}`));
  assert.ok(out.thumbUrl.endsWith('_thumb.webp'));
});

test('rejects a script renamed to .jpg', async () => {
  const fake = Buffer.concat([Buffer.from('<script>alert(1)</script>'), Buffer.alloc(100, 65)]);
  await assert.rejects(() => imageService.processVehicleImage(fake), /genuine JPEG, PNG or WebP/);
});

test('rejects a file with a PNG header but garbage content', async () => {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fake = Buffer.concat([sig, Buffer.alloc(200, 1)]);
  await assert.rejects(() => imageService.processVehicleImage(fake), /could not be read|corrupt/);
});

test('rejects images below the minimum size', async () => {
  await assert.rejects(async () => imageService.processVehicleImage(await makeImage('png', 100, 80)), /too small/);
});

test('rejects files over 8 MB', async () => {
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(9 * 1024 * 1024)]);
  await assert.rejects(() => imageService.processVehicleImage(big), /8 MB/);
});

test('identical pictures give identical fingerprints; different ones differ', async () => {
  const a = await imageService.processVehicleImage(await makeImage('png', 800, 600));
  const b = await imageService.processVehicleImage(await makeImage('jpeg', 640, 480));
  stored.push(a.storageKey, b.storageKey);
  assert.equal(imageService.hammingDistance(a.phash, b.phash), 0);
  assert.equal(imageService.hammingDistance('0000000000000000', 'ffffffffffffffff'), 64);
  assert.equal(imageService.hammingDistance('bad', 'worse'), 64);
});

test('EXIF/GPS metadata is stripped from the stored file', async () => {
  const withExif = await sharp({
    create: { width: 800, height: 600, channels: 3, background: '#336699' },
  })
    .jpeg()
    .withExif({ IFD0: { Copyright: 'secret-owner-name' } })
    .toBuffer();
  const out = await imageService.processVehicleImage(withExif);
  stored.push(out.storageKey);
  const file = fs.readFileSync(`${imageService.UPLOAD_ROOT}/${out.storageKey}`);
  assert.ok(!file.includes('secret-owner-name'));
  const meta = await sharp(file).metadata();
  assert.equal(meta.exif, undefined);
});

test('deleteVehicleImage ignores keys it did not create (path traversal guard)', async () => {
  const marker = `${imageService.UPLOAD_ROOT}/../traversal-marker.txt`;
  fs.writeFileSync(marker, 'keep me');
  await imageService.deleteVehicleImage('vehicles/../../traversal-marker.txt');
  await imageService.deleteVehicleImage('../traversal-marker.txt');
  assert.ok(fs.existsSync(marker));
  fs.rmSync(marker, { force: true });
});

test('deleteVehicleImage removes both files for a valid key', async () => {
  const out = await imageService.processVehicleImage(await makeImage('jpeg'));
  await imageService.deleteVehicleImage(out.storageKey);
  assert.ok(!fs.existsSync(`${imageService.UPLOAD_ROOT}/${out.storageKey}`));
  assert.ok(!fs.existsSync(`${imageService.UPLOAD_ROOT}/${out.storageKey.replace('.webp', '_thumb.webp')}`));
});

// =============================================================
// END OF FILE: backend/tests/imageService.test.js
// =============================================================
