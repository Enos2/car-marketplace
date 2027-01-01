// =============================================================
// FILE: backend/src/jobs/adminDigestCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sends the daily administrator security email (services/adminDigest.js)
//   at 07:30 Nairobi time to ALERT_EMAIL, but only when the security
//   overview has at least one "warn" level warning. A quiet day sends
//   nothing. Without ALERT_EMAIL the job does nothing. Switch it off with
//   ADMIN_DIGEST_ENABLED=false. Safe with several API instances: a database
//   lock lets one run the job.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const emailService = require('../services/emailService');
const notificationEmail = require('../services/notificationEmailService');
const { sendAdminDigest } = require('../services/adminDigest');
const { getOverview } = require('../controllers/adminSecurityController');
const { withLock } = require('../services/jobLockService');

const LOCK_TTL_MS = 30 * 60 * 1000;

let task = null;

function start() {
  if (process.env.ADMIN_DIGEST_ENABLED === 'false') {
    logger.info('Admin security digest disabled (ADMIN_DIGEST_ENABLED=false)');
    return;
  }
  task = cron.schedule(
    '30 7 * * *',
    async () => {
      try {
        const to = (process.env.ALERT_EMAIL || '').trim();
        if (!to) {
          logger.info('Admin security digest skipped: ALERT_EMAIL is not set');
          return;
        }
        const base = notificationEmail.baseUrl(env.CLIENT_ORIGINS);
        const out = await withLock('admin-digest', LOCK_TTL_MS, () =>
          sendAdminDigest({ gather: getOverview, send: emailService.send, to, base })
        );
        if (out.ran) logger.info('Admin security digest completed', out.result);
        else logger.info('Admin security digest skipped: another instance is running it');
      } catch (err) {
        logger.error('Admin security digest failed', { message: err.message });
      }
    },
    { timezone: 'Africa/Nairobi' }
  );
  logger.info('Admin security digest scheduled (daily 07:30 Nairobi)');
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/adminDigestCron.js
// PROJECT: Rotavo Motors
// =============================================================