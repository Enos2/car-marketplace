// =============================================================
// FILE: backend/src/jobs/viewingSweepCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Registers the viewing sweep (receipt review status and the "viewing
//   tomorrow" reminders) on a fixed interval.
//   Gated by env.VIEWING_SWEEP_ENABLED. With several API instances a
//   database lock (services/jobLockService.js) lets only one run each sweep.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const { sweepAll } = require('../services/viewingSweep');
const { withLock } = require('../services/jobLockService');

const LOCK_TTL_MS = 10 * 60 * 1000;

let task = null;

function start() {
  if (!env.VIEWING_SWEEP_ENABLED) {
    logger.info('Viewing sweep disabled (VIEWING_SWEEP_ENABLED=false)');
    return;
  }

  const minutes = env.VIEWING_SWEEP_INTERVAL_MINUTES;
  const expr = `*/${minutes} * * * *`;

  task = cron.schedule(
    expr,
    async () => {
      const startedAt = Date.now();
      try {
        const out = await withLock('viewing-sweep', LOCK_TTL_MS, () => sweepAll());
        if (!out.ran) {
          logger.info('Viewing sweep skipped: another instance is running it');
          return;
        }
        const results = out.result;
        logger.info('Viewing sweep completed', {
          elapsedMs: Date.now() - startedAt,
          pending: results.pending,
          postponed: results.postponed,
          rescheduled: results.rescheduled,
          reminders: results.reminders,
        });
      } catch (err) {
        logger.error('Viewing sweep failed', { message: err.message });
      }
    },
    { scheduled: true }
  );

  logger.info('Viewing sweep scheduled', { intervalMinutes: minutes });
}

function stop() {
  if (task) {
    task.stop();
    task = null;
    logger.info('Viewing sweep stopped');
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/viewingSweepCron.js
// =============================================================