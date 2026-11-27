// =============================================================
// FILE: backend/src/services/imageService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Server-side image processing and storage for vehicle photos.
//
//   Safety steps, in order:
//     1. Detect the REAL format from the file's first bytes
//        (JPEG, PNG or WebP). The browser-supplied MIME type is
//        never trusted.
//     2. Read dimensions without decoding the whole picture and
//        reject images that are too small or have too many pixels
//        (decompression-bomb protection).
//     3. Re-encode with sharp to WebP. This strips EXIF/GPS data and
//        any hidden payload. Produces a main image and a thumbnail.
//     4. Fingerprint the result (SHA-256 and a perceptual hash) so
//        the same photo reused across listings can be flagged.
//     5. Store under a random key. The original filename is never
//        used in a path.
//
//   Storage drivers (STORAGE_DRIVER):
//     local  files under backend/uploads/ (development, single server)
//     s3     any S3-compatible bucket (AWS S3, Cloudflare R2, etc.)
//            Needs:  npm install @aws-sdk/client-s3
//            Public URL = S3_PUBLIC_BASE_URL + "/" + key
// =============================================================

'use strict';

const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'uploads');

const MAX_WIDTH = 1600;
const THUMB_WIDTH = 400;
const MAX_INPUT_BYTES = 8 * 1024 * 1024; // 8 MB per file
const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
const MAX_INPUT_PIXELS = 40_000_000; // 40 megapixels (about 7000 x 5700)
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'];

// ---------- format detection ---------------------------------
/**
 * Look at the first bytes of the file and return 'jpeg', 'png',
 * 'webp', or null when it is none of those.
 * @param {Buffer} buf
 */
function detectImageFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;

  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';

  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngSignature.every((byte, i) => buf[i] === byte)) return 'png';

  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

// ---------- fingerprints -------------------------------------
function sha256Of(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * 64-bit "average hash": shrink to 8x8 greyscale, set a bit for each
 * pixel brighter than the mean. Similar pictures give similar hashes,
 * even after resizing or recompression. Returned as 16 hex characters.
 */
async function perceptualHash(buffer) {
  const { data } = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .greyscale()
    .resize(8, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let sum = 0;
  for (let i = 0; i < 64; i++) sum += data[i];
  const mean = sum / 64;

  let bits = 0n;
  for (let i = 0; i < 64; i++) {
    bits = (bits << 1n) | (data[i] > mean ? 1n : 0n);
  }
  return bits.toString(16).padStart(16, '0');
}

/** Number of differing bits between two 16-character hex hashes. */
function hammingDistance(a, b) {
  if (!a || !b || a.length !== 16 || b.length !== 16) return 64;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x > 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

// ---------- storage drivers ----------------------------------
function monthPath() {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${yyyy}/${mm}`;
}

let s3Client = null;
let s3Commands = null;

function getS3() {
  if (s3Client) return { client: s3Client, commands: s3Commands };
  let sdk;
  try {
    // eslint-disable-next-line global-require
    sdk = require('@aws-sdk/client-s3');
  } catch {
    throw ApiError.internal('Image storage is not available');
  }
  s3Client = new sdk.S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: !!env.S3_ENDPOINT,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  });
  s3Commands = { Put: sdk.PutObjectCommand, Delete: sdk.DeleteObjectCommand };
  return { client: s3Client, commands: s3Commands };
}

async function putObject(key, body) {
  if (env.STORAGE_DRIVER === 's3') {
    const { client, commands } = getS3();
    await client.send(
      new commands.Put({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      })
    );
    return;
  }
  const full = path.join(UPLOAD_ROOT, key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, body, { flag: 'wx' }); // 'wx' never overwrites an existing file
}

async function removeObject(key) {
  try {
    if (env.STORAGE_DRIVER === 's3') {
      const { client, commands } = getS3();
      await client.send(new commands.Delete({ Bucket: env.S3_BUCKET, Key: key }));
      return;
    }
    await fs.unlink(path.join(UPLOAD_ROOT, key));
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      logger.warn('Could not delete stored image', { key, reason: err.message });
    }
  }
}

function publicUrl(key) {
  if (env.STORAGE_DRIVER === 's3') return `${env.S3_PUBLIC_BASE_URL}/${key}`;
  return `/uploads/${key}`;
}

/** Only keys we generate ourselves are allowed (blocks path traversal). */
function isSafeKey(key) {
  return (
    typeof key === 'string' &&
    /^vehicles\/\d{4}\/\d{2}\/[a-f0-9]{32}\.webp$/.test(key)
  );
}

function thumbKeyFor(key) {
  return key.replace(/\.webp$/, '_thumb.webp');
}

// ---------- main entry points --------------------------------
/**
 * Validate, re-encode and store one uploaded photo.
 * @param {Buffer} buffer raw upload
 * @returns {Promise<{storageKey:string, url:string, thumbUrl:string, width:number, height:number,
 *                    sizeBytes:number, mimeType:string, sha256:string, phash:string}>}
 */
async function processVehicleImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.badRequest('Empty image file');
  }
  if (buffer.length > MAX_INPUT_BYTES) {
    throw ApiError.badRequest('Image exceeds the 8 MB limit');
  }

  const detected = detectImageFormat(buffer);
  if (!detected || !ALLOWED_FORMATS.includes(detected)) {
    throw ApiError.badRequest('Only genuine JPEG, PNG or WebP images are accepted');
  }

  const input = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' };

  let meta;
  try {
    meta = await sharp(buffer, input).metadata();
  } catch {
    throw ApiError.badRequest('This image could not be read. It may be corrupt.');
  }
  if (meta.format !== detected) {
    throw ApiError.badRequest('Image content does not match its file type');
  }
  if (!meta.width || !meta.height) {
    throw ApiError.badRequest('This image could not be read');
  }
  if (meta.width * meta.height > MAX_INPUT_PIXELS) {
    throw ApiError.badRequest('Image dimensions are too large');
  }
  if (meta.width < MIN_WIDTH || meta.height < MIN_HEIGHT) {
    throw ApiError.badRequest(`Image is too small (minimum ${MIN_WIDTH} x ${MIN_HEIGHT} pixels)`);
  }

  let main;
  let thumb;
  let phash;
  try {
    // sharp drops metadata (EXIF/GPS) unless asked to keep it.
    main = await sharp(buffer, input)
      .rotate()
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    thumb = await sharp(buffer, input)
      .rotate()
      .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();

    phash = await perceptualHash(buffer);
  } catch {
    throw ApiError.badRequest('This image could not be processed');
  }

  const key = crypto.randomBytes(16).toString('hex');
  const storageKey = `vehicles/${monthPath()}/${key}.webp`;
  const thumbKey = thumbKeyFor(storageKey);

  await putObject(storageKey, main.data);
  try {
    await putObject(thumbKey, thumb);
  } catch (err) {
    await removeObject(storageKey); // never leave half a pair behind
    throw err;
  }

  return {
    storageKey,
    url: publicUrl(storageKey),
    thumbUrl: publicUrl(thumbKey),
    width: main.info.width,
    height: main.info.height,
    sizeBytes: main.info.size,
    mimeType: 'image/webp',
    sha256: sha256Of(main.data),
    phash,
  };
}

/**
 * Delete an image and its thumbnail. Best effort: never throws, and
 * ignores any key that did not come from this service.
 */
async function deleteVehicleImage(storageKey) {
  const key = String(storageKey || '').replace(/\\/g, '/');
  if (!isSafeKey(key)) return;
  await removeObject(key);
  await removeObject(thumbKeyFor(key));
}

module.exports = {
  UPLOAD_ROOT,
  MAX_INPUT_BYTES,
  detectImageFormat,
  hammingDistance,
  processVehicleImage,
  deleteVehicleImage,
};

// =============================================================
// END OF FILE: backend/src/services/imageService.js
// =============================================================
