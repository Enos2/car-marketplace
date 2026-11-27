// =============================================================
// FILE: backend/scripts/syncIndexes.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Check, and optionally create, the MongoDB indexes the app
//   needs. Run it against production before a release so that
//   searches, bids and the unique viewing-slot protection are
//   backed by real indexes.
//
//   Usage (from the backend folder):
//     node scripts/syncIndexes.js                 # report only, changes nothing
//     node scripts/syncIndexes.js --apply         # create missing indexes
//     node scripts/syncIndexes.js --apply --drop-extra
//                                                 # also drop indexes that are not
//                                                 # in the code (asks for nothing,
//                                                 # so read the report first)
//
//   Safe by default: without --apply it only reports. Even with
//   --apply it only CREATES indexes; dropping needs --drop-extra.
//   A unique index can fail to build if existing data already breaks
//   the rule; the script prints that error and carries on with the
//   remaining models, then exits with code 1.
//
//   The connection string is read from MONGODB_URI in the project
//   root .env, the same file the server uses.
// =============================================================

'use strict';

const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');

const APPLY = process.argv.includes('--apply');
const DROP_EXTRA = process.argv.includes('--drop-extra');

function loadAllModels() {
  const dir = path.resolve(__dirname, '../src/models');
  for (const file of fs.readdirSync(dir)) {
    if (file.endsWith('.js')) require(path.join(dir, file));
  }
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !uri.trim()) {
    console.error('MONGODB_URI is not set. Check the .env file in the project root.');
    process.exit(1);
  }

  loadAllModels();
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false });
  console.log(`Connected. Mode: ${APPLY ? (DROP_EXTRA ? 'APPLY + DROP EXTRA' : 'APPLY (create only)') : 'REPORT ONLY'}\n`);

  let problems = 0;

  for (const name of mongoose.modelNames().sort()) {
    const Model = mongoose.model(name);
    try {
      const diff = await Model.diffIndexes();
      const toCreate = diff.toCreate || [];
      const toDrop = diff.toDrop || [];

      if (toCreate.length === 0 && toDrop.length === 0) {
        console.log(`OK       ${name}`);
        continue;
      }

      console.log(`CHANGES  ${name}`);
      for (const idx of toCreate) console.log(`   missing in database: ${JSON.stringify(idx)}`);
      for (const idx of toDrop) console.log(`   not in code:         ${idx}`);

      if (APPLY) {
        if (toCreate.length > 0) {
          await Model.createIndexes();
          console.log('   -> created missing indexes');
        }
        if (DROP_EXTRA && toDrop.length > 0) {
          for (const idx of toDrop) await Model.collection.dropIndex(idx);
          console.log('   -> dropped extra indexes');
        }
      }
    } catch (err) {
      problems += 1;
      console.error(`FAILED   ${name}: ${err.message}`);
    }
  }

  await mongoose.disconnect();
  if (!APPLY) console.log('\nReport only. Re-run with --apply to create the missing indexes.');
  process.exit(problems > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Index check failed:', err.message);
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/syncIndexes.js
// =============================================================
