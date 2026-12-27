// =============================================================
// FILE: backend/src/jobs/sellerDigestCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Sends the weekly seller digest email (services/sellerDigest.js) every
//   Monday at 08:00 Nairobi time, to sellers who turned on email alerts.
//   Each email carries that seller's own one-click "stop" link
//   (services/unsubscribeToken.js). Switch the job off with
//   SELLER_DIGEST_ENABLED=false. Safe with several API instances: a
//   database lock lets one run the job, and a unique row per seller per
//   week stops any double sending even if the job runs twice.
//   The "needs your attention" lines include viewings whose outcome was not
//   recorded, reviews without a reply and buyer messages left unread.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const Inquiry = require('../models/Inquiry');
const Offer = require('../models/Offer');
const Payment = require('../models/Payment');
const Viewing = require('../models/Viewing');
const Review = require('../models/Review');
const Message = require('../models/Message');
const Auction = require('../models/Auction');
const DigestLog = require('../models/DigestLog');
const emailService = require('../services/emailService');
const notificationEmail = require('../services/notificationEmailService');
const { sendWeeklyDigests } = require('../services/sellerDigest');
const { withLock } = require('../services/jobLockService');
const { signUnsubscribeToken } = require('../services/unsubscribeToken');

const LOCK_TTL_MS = 30 * 60 * 1000;

let task = null;

function start() {
  if (process.env.SELLER_DIGEST_ENABLED === 'false') {
    logger.info('Seller digest disabled (SELLER_DIGEST_ENABLED=false)');
    return;
  }
  task = cron.schedule(
    '0 8 * * 1',
    async () => {
      try {
        const base = notificationEmail.baseUrl(env.CLIENT_ORIGINS);
        const out = await withLock('seller-digest', LOCK_TTL_MS, () =>
          sendWeeklyDigests({
            User, DigestLog, Vehicle, Inquiry, Offer, Payment, Viewing, Review, Message, Auction,
            offsetMinutes: env.VIEWING_TZ_OFFSET_MINUTES,
            buttonEmail: emailService.buttonEmail,
            base,
            makeUnsubscribeUrl: (userId) => `${base}/unsubscribe?t=${signUnsubscribeToken(userId)}`,
          })
        );
        if (out.ran) logger.info('Seller digest completed', out.result);
        else logger.info('Seller digest skipped: another instance is running it');
      } catch (err) {
        logger.error('Seller digest failed', { message: err.message });
      }
    },
    { timezone: 'Africa/Nairobi' }
  );
  logger.info('Seller digest scheduled (Mondays 08:00 Nairobi)');
}

function stop() {
  if (task) {
    task.stop();
    task = null;
  }
}

module.exports = { start, stop };

// =============================================================
// END OF FILE: backend/src/jobs/sellerDigestCron.js
// PROJECT: Rotavo Motors
// =============================================================