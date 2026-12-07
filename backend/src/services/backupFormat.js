// =============================================================
// FILE: backend/src/services/backupFormat.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The file format of a database backup (pure, no database, tested).
//
//   A backup is a gzip-compressed text file with one JSON object per line:
//     line 1      header   { rotavo: "backup", version: 1, createdAt, collections: [names] }
//     other lines record   { c: "<collection>", d: <document in Extended JSON> }
//   Extended JSON keeps ObjectIds, dates and big numbers exact, so a restored
//   document is identical to the original.
//
//   encodeLine(collection, doc) / decodeLine(text) convert one record.
//   parseHeader(text) checks the first line and refuses anything that is
//   not a Rotavo Motors backup of a version this code understands.
//   Collection names are checked (letters, digits, dot, underscore, dash)
//   so a doctored file cannot write outside the app's own collections.
// =============================================================

'use strict';

const { EJSON } = require('mongoose').mongo.BSON;

const FORMAT_VERSION = 1;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;

function isSafeName(name) {
  return typeof name === 'string' && NAME_RE.test(name) && !name.startsWith('system.');
}

function encodeHeader(collections, now = new Date()) {
  return JSON.stringify({
    rotavo: 'backup',
    version: FORMAT_VERSION,
    createdAt: now.toISOString(),
    collections: collections.filter(isSafeName),
  });
}

function parseHeader(text) {
  let h;
  try { h = JSON.parse(text); } catch { throw new Error('This is not a Rotavo Motors backup file'); }
  if (!h || h.rotavo !== 'backup') throw new Error('This is not a Rotavo Motors backup file');
  if (h.version !== FORMAT_VERSION) throw new Error(`Unsupported backup version ${h.version}`);
  if (!Array.isArray(h.collections) || !h.collections.every(isSafeName)) {
    throw new Error('The backup lists an invalid collection name');
  }
  return h;
}

function encodeLine(collection, doc) {
  if (!isSafeName(collection)) throw new Error(`Invalid collection name: ${collection}`);
  return JSON.stringify({ c: collection, d: EJSON.serialize(doc, { relaxed: false }) });
}

function decodeLine(text) {
  let rec;
  try { rec = JSON.parse(text); } catch { throw new Error('A line of the backup is damaged'); }
  if (!rec || !isSafeName(rec.c) || typeof rec.d !== 'object' || rec.d === null) {
    throw new Error('A line of the backup is damaged');
  }
  return { collection: rec.c, doc: EJSON.deserialize(rec.d, { relaxed: true }) };
}

module.exports = { FORMAT_VERSION, isSafeName, encodeHeader, parseHeader, encodeLine, decodeLine };

// =============================================================
// END OF FILE: backend/src/services/backupFormat.js
// PROJECT: Rotavo Motors
// =============================================================
