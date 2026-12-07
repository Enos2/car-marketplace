// =============================================================
// FILE: backend/scripts/backupDb.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Save the whole database to one compressed file.
//
//   Usage (from the backend folder):
//     npm run backup                       # writes backups/rotavo-<date>.ndjson.gz
//     node scripts/backupDb.js my-file.ndjson.gz
//
//   What is saved: every collection (users, listings, payments, audit log...).
//   What is NOT saved: uploaded photos. With STORAGE_DRIVER=local copy the
//   uploads folder; with s3 turn on versioning on the bucket.
//
//   THE FILE HOLDS PRIVATE DATA (password hashes, MFA secrets, messages,
//   phone numbers). It is written readable by you only, and the backups/
//   folder is ignored by git. Keep it somewhere safe and never email it.
//
//   Reads only; it never changes the database. The connection string is
//   MONGODB_URI from the project root .env, the same file the server uses.
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const fmt = require('../src/services/backupFormat');

function stamp(d = new Date()) {
  return d.toISOString().replace(/[:T]/g, '-').slice(0, 19);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set in the project root .env');

  const dir = path.resolve(__dirname, '../backups');
  const out = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(dir, `rotavo-${stamp()}.ndjson.gz`);
  fs.mkdirSync(path.dirname(out), { recursive: true });

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const db = mongoose.connection.db;
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter(fmt.isSafeName)
    .sort();

  const gzip = zlib.createGzip();
  const file = fs.createWriteStream(out, { mode: 0o600 });
  gzip.pipe(file);
  const done = new Promise((resolve, reject) => { file.on('finish', resolve); file.on('error', reject); gzip.on('error', reject); });

  const write = (line) => new Promise((resolve) => { if (gzip.write(`${line}\n`)) resolve(); else gzip.once('drain', resolve); });

  await write(fmt.encodeHeader(names));
  let total = 0;
  for (const name of names) {
    let count = 0;
    for await (const doc of db.collection(name).find({})) {
      await write(fmt.encodeLine(name, doc));
      count += 1;
    }
    total += count;
    console.log(`  ${name}: ${count}`);
  }
  gzip.end();
  await done;
  await mongoose.disconnect();

  const kb = Math.round(fs.statSync(out).size / 1024);
  console.log(`\nBackup written: ${out}`);
  console.log(`${total} records in ${names.length} collections, ${kb} KB.`);
  console.log('This file holds private data. Keep it safe. Photos are not included.');
}

main().catch(async (err) => {
  console.error(`Backup failed: ${err.message}`);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/backupDb.js
// PROJECT: Rotavo Motors
// =============================================================
