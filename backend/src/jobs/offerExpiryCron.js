// =============================================================
// FILE: backend/src/jobs/offerExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Every 15 minutes, closes price offers that nobody answered within
//   72 hours. Switch off with OFFER_EXPIRY_ENABLED=false. With several
//   API instances a database lock (services/jobLockService.js) makes
//   sure only one runs each sweep.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const Offer = require('../models/Offer');
const { notify } = require('../services/notificationService');
const { sweepOffers } = require('../services/offerSweep');
const { withLock } = require('../services/jobLockService');

const LOCK_TTL_MS = 10 * 60 * 1000;

let task = null;
let running = false;

function start() {
  if (!env.OFFER_EXPIRY_ENABLED) {
    logger.info('Offer expiry disabled (OFFER_EXPIRY_ENABLED=false)');
    return;
  }
  task = cron.schedule('*/15 * * * *', async () => {
    if (running) return;
    running = true;
    try {
      const out = await withLock('offer-expiry', LOCK_TTL_MS, () => sweepOffers({ Offer, notify }));
      if (out.ran) {
        if (out.result.expired) logger.info('Offer expiry sweep completed', out.result);
      } else {
        logger.info('Offer expiry sweep skipped: another instance is running it');
      }
    } catch (err) {
      logger.error('Offer expiry sweep failed', { message: err.message });
    } finally {
      running = false;
    }
  });
  logger.info('Offer expiry scheduled');
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/offerExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
