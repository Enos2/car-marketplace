// =============================================================
// FILE: backend/src/services/jobLockService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Run a scheduled job on only one API instance at a time, so the
//   site can run several instances without sending reminders twice.
//
//   How it works: acquire() writes one JobLock document with a single
//   atomic "upsert if not currently locked". If another instance holds
//   the lock, the database answers with a duplicate-key error and
//   acquire() returns false. The lock lasts ttlMs and then expires on
//   its own, so a crashed instance never blocks the job for long.
//   Each acquire also writes lastRunAt, the heartbeat the admin overview reads.
//   release() gives the lock back early, only if we still own it.
//
//   withLock() runs fn when the lock is ours and returns
//   { ran: true, result } or { ran: false } when someone else has it.
//   The model is passed in (default: the real JobLock) so the logic can
//   be tested without a database.
// =============================================================

'use strict';

const crypto = require('crypto');

const INSTANCE_ID = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

function realModel() {
  // Loaded lazily so tests that use a fake model never touch mongoose.
  // eslint-disable-next-line global-require
  return require('../models/JobLock');
}

/**
 * @returns {Promise<boolean>} true when this instance now holds the lock
 */
async function acquire(name, ttlMs, { model = realModel(), now = Date.now(), owner = INSTANCE_ID } = {}) {
  try {
    await model.findOneAndUpdate(
      { name, lockedUntil: { $lte: new Date(now) } },
      { $set: { lockedUntil: new Date(now + ttlMs), owner, lastRunAt: new Date(now) } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return true;
  } catch (err) {
    // A locked job makes the upsert try to insert a second "name": the unique index refuses it.
    if (err && err.code === 11000) return false;
    throw err;
  }
}

async function release(name, { model = realModel(), owner = INSTANCE_ID } = {}) {
  await model.updateOne({ name, owner }, { $set: { lockedUntil: new Date(0) } });
}

/**
 * @template T
 * @param {string} name   stable job name, for example "listing-expiry"
 * @param {number} ttlMs  longer than the job normally takes (it is also the crash-recovery time)
 * @param {() => Promise<T>} fn
 * @returns {Promise<{ ran: boolean, result?: T }>}
 */
async function withLock(name, ttlMs, fn, opts = {}) {
  const got = await acquire(name, ttlMs, opts);
  if (!got) return { ran: false };
  try {
    const result = await fn();
    return { ran: true, result };
  } finally {
    try {
      await release(name, opts);
    } catch {
      /* the lock expires by itself */
    }
  }
}

module.exports = { INSTANCE_ID, acquire, release, withLock };

// =============================================================
// END OF FILE: backend/src/services/jobLockService.js
// PROJECT: Rotavo Motors
// =============================================================