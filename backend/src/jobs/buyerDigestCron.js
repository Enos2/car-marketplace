// =============================================================
// FILE: backend/src/jobs/buyerDigestCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sends the weekly buyer digest email (services/buyerDigest.js) every
//   Saturday at 09:00 Nairobi time, to buyers who turned on email alerts
//   and have saved cars that dropped in price or were sold. Each email
//   carries that buyer's own one-click "stop" link
//   (services/unsubscribeToken.js). Switch the job off with
//   BUYER_DIGEST_ENABLED=false. Safe with several API instances: a
//   database lock lets one run the job, and a unique row per buyer per
//   week stops any double sending even if the job runs twice.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Favorite = require('../models/Favorite');
const BuyerDigestLog = require('../models/BuyerDigestLog');
const emailService = require('../services/emailService');
const notificationEmail = require('../services/notificationEmailService');
const { sendBuyerDigests } = require('../services/buyerDigest');
const { withLock } = require('../services/jobLockService');
const { signUnsubscribeToken } = require('../services/unsubscribeToken');

const LOCK_TTL_MS = 30 * 60 * 1000;

let task = null;

function start() {
  if (process.env.BUYER_DIGEST_ENABLED === 'false') {
    logger.info('Buyer digest disabled (BUYER_DIGEST_ENABLED=false)');
    return;
  }
  task = cron.schedule(
    '0 9 * * 6',
    async () => {
      try {
        const base = notificationEmail.baseUrl(env.CLIENT_ORIGINS);
        const out = await withLock('buyer-digest', LOCK_TTL_MS, () =>
          sendBuyerDigests({
            User, Favorite, Vehicle, BuyerDigestLog,
            buttonEmail: emailService.buttonEmail,
            base,
            makeUnsubscribeUrl: (userId) => `${base}/unsubscribe?t=${signUnsubscribeToken(userId)}`,
          })
        );
        if (out.ran) logger.info('Buyer digest completed', out.result);
        else logger.info('Buyer digest skipped: another instance is running it');
      } catch (err) {
        logger.error('Buyer digest failed', { message: err.message });
      }
    },
    { timezone: 'Africa/Nairobi' }
  );
  logger.info('Buyer digest scheduled (Saturdays 09:00 Nairobi)');
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/buyerDigestCron.js
// PROJECT: Rotavo Motors
// =============================================================