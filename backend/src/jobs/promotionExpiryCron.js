// =============================================================
// FILE: backend/src/jobs/promotionExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Every 15 minutes, clears promotions that have run out and tells the
//   seller (services/promotionSweep.js). Runs together with listing
//   expiry: switch both off with LISTING_EXPIRY_ENABLED=false. With
//   several API instances a database lock (services/jobLockService.js)
//   makes sure only one runs each sweep.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const Vehicle = require('../models/Vehicle');
const { notify } = require('../services/notificationService');
const { sweepPromotions } = require('../services/promotionSweep');
const { withLock } = require('../services/jobLockService');

const LOCK_TTL_MS = 10 * 60 * 1000;

let task = null;
let running = false;

function start() {
  if (!env.LISTING_EXPIRY_ENABLED) {
    logger.info('Promotion expiry disabled (LISTING_EXPIRY_ENABLED=false)');
    return;
  }
  task = cron.schedule('*/15 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const out = await withLock('promotion-expiry', LOCK_TTL_MS, () => sweepPromotions({ Vehicle, notify }));
      if (out.ran) {
        if (out.result.cleared) logger.info('Promotion expiry sweep completed', out.result);
      } else {
        logger.info('Promotion expiry sweep skipped: another instance is running it');
      }
    } catch (err) {
      logger.error('Promotion expiry sweep failed', { message: err.message });
    } finally {
      running = false;
    }
  });
  logger.info('Promotion expiry scheduled');
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/promotionExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
