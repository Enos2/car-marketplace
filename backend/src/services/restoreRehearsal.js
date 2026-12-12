// =============================================================
// FILE: backend/src/services/restoreRehearsal.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The logic behind `npm run restore:rehearse` (tested with a fake
//   database, no MongoDB needed). A rehearsal restores a backup into a
//   SEPARATE scratch database on the same server, checks that every
//   collection came back with the right number of documents, and then
//   deletes the scratch database. The live database is never touched.
//
//   rehearsalDbName(liveName)       "rotavo" -> "rotavo_restore_rehearsal"
//   assertSafeTarget(live, target)  throws unless the target is a different
//                                   database whose name ends in
//                                   "_restore_rehearsal"
//   restoreInto(db, lines)          reads the header, writes the records, returns
//                                   per-collection { expected, actual, ok }
// =============================================================

'use strict';

const fmt = require('./backupFormat');

const SUFFIX = '_restore_rehearsal';
const BATCH = 500;

function rehearsalDbName(liveName) {
  const base = String(liveName || 'rotavo').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || 'rotavo';
  return `${base}${SUFFIX}`;
}

function assertSafeTarget(liveName, targetName) {
  if (!targetName || typeof targetName !== 'string' || !targetName.endsWith(SUFFIX)) {
    throw new Error(`The scratch database name must end in "${SUFFIX}"`);
  }
  if (targetName === liveName) throw new Error('The scratch database must not be the live database');
}

/**
 * Write every record of the backup into `db` and compare counts.
 * `lines` is an array or async iterable of backup lines, header first (the
 * header is read here). A scratch database that already holds documents is
 * refused: a rehearsal needs an empty one.
 */
async function restoreInto(db, lines) {
  let header = null;
  const expected = {};
  const pending = {};
  const flush = async (name) => {
    const batch = pending[name];
    if (!batch || batch.length === 0) return;
    pending[name] = [];
    await db.collection(name).insertMany(batch, { ordered: false });
  };

  for await (const line of lines) {
    if (!line) continue;
    if (!header) {
      header = fmt.parseHeader(line);
      for (const name of header.collections) {
        const n = await db.collection(name).estimatedDocumentCount();
        if (n > 0) throw new Error(`The scratch database already has ${n} documents in "${name}". Drop it first.`);
      }
      continue;
    }
    const { collection, doc } = fmt.decodeLine(line);
    if (!header.collections.includes(collection)) throw new Error('The backup has a record for a collection its header does not list');
    (pending[collection] = pending[collection] || []).push(doc);
    expected[collection] = (expected[collection] || 0) + 1;
    if (pending[collection].length >= BATCH) await flush(collection);
  }
  if (!header) throw new Error('The backup file is empty');
  for (const name of Object.keys(pending)) await flush(name);

  const result = {};
  for (const name of header.collections) {
    const actual = await db.collection(name).countDocuments({});
    const want = expected[name] || 0;
    result[name] = { expected: want, actual, ok: actual === want };
  }
  return result;
}

function summarise(result) {
  const names = Object.keys(result).sort();
  const bad = names.filter((n) => !result[n].ok);
  return { ok: bad.length === 0, collections: names.length, bad };
}

module.exports = { SUFFIX, rehearsalDbName, assertSafeTarget, restoreInto, summarise };

// =============================================================
// END OF FILE: backend/src/services/restoreRehearsal.js
// PROJECT: Rotavo Motors
// =============================================================