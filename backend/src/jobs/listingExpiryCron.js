// =============================================================
// FILE: backend/src/jobs/listingExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Runs once an hour (minute 17). Expires published listings whose
//   lifetime has passed and sends the "expires soon" reminder.
//   Switch off with LISTING_EXPIRY_ENABLED=false. It runs inside the
//   API process; with several instances a database lock
//   (services/jobLockService.js) makes sure only one runs each sweep.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const { sweepListings } = require('../services/listingLifecycleService');
const { withLock } = require('../services/jobLockService');

const LOCK_TTL_MS = 10 * 60 * 1000;

let task = null;
let running = false;

function start() {
  if (!env.LISTING_EXPIRY_ENABLED) {
    logger.info('Listing expiry disabled (LISTING_EXPIRY_ENABLED=false)');
    return;
  }
  task = cron.schedule('17 * * * *', async () => {
    if (running) return;
    running = true;
    const startedAt = Date.now();
    try {
      const out = await withLock('listing-expiry', LOCK_TTL_MS, () =>
        sweepListings({
          lifetimeDays: env.LISTING_LIFETIME_DAYS,
          reminderDays: env.LISTING_REMINDER_DAYS,
        })
      );
      if (out.ran) logger.info('Listing expiry sweep completed', { elapsedMs: Date.now() - startedAt, ...out.result });
      else logger.info('Listing expiry sweep skipped: another instance is running it');
    } catch (err) {
      logger.error('Listing expiry sweep failed', { message: err.message });
    } finally {
      running = false;
    }
  });
  logger.info('Listing expiry scheduled', { lifetimeDays: env.LISTING_LIFETIME_DAYS });
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/listingExpiryCron.js
// =============================================================
