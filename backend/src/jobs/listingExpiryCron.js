// =============================================================
// FILE: backend/src/jobs/listingExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Runs once an hour (minute 17). Expires published listings whose
//   lifetime has passed and sends the "expires soon" reminder.
//   Switch off with LISTING_EXPIRY_ENABLED=false. Like the other
//   sweeps it runs inside the API process, so run one instance.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const { sweepListings } = require('../services/listingLifecycleService');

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
      const r = await sweepListings({
        lifetimeDays: env.LISTING_LIFETIME_DAYS,
        reminderDays: env.LISTING_REMINDER_DAYS,
      });
      logger.info('Listing expiry sweep completed', { elapsedMs: Date.now() - startedAt, ...r });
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
