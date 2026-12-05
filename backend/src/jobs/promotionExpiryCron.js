// =============================================================
// FILE: backend/src/jobs/promotionExpiryCron.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Every 15 minutes, clears promotions that have run out and tells the
//   seller (services/promotionSweep.js), warns sellers a day before a
//   promotion ends (once per promotion), refreshes the "Best match" score
//   of listings (services/rankingSweep.js), and settles promotion payments
//   whose result never arrived (services/paymentService.js sweepPayments:
//   asks M-Pesa, then starts the promotion or expires the payment).
//   Runs together with listing expiry: switch both off with
//   LISTING_EXPIRY_ENABLED=false. With several API instances a database
//   lock (services/jobLockService.js) makes sure only one runs each sweep.
// =============================================================

'use strict';

const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const Vehicle = require('../models/Vehicle');
const { notify } = require('../services/notificationService');
const Payment = require('../models/Payment');
const User = require('../models/User');
const emailService = require('../services/emailService');
const { makeReceiptSender } = require('../services/paymentReceipt');
const audit = require('../services/auditService');
const { getProvider } = require('../services/paymentProviders');
const { sweepPayments } = require('../services/paymentService');
const { sweepPromotions, remindEndingPromotions } = require('../services/promotionSweep');
const { recomputeRanks } = require('../services/rankingSweep');
const { withLock } = require('../services/jobLockService');

const sendReceipt = makeReceiptSender({ User, buttonEmail: emailService.buttonEmail, appUrl: env.APP_URL });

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
      const out = await withLock('promotion-expiry', LOCK_TTL_MS, async () => {
        const promotions = await sweepPromotions({ Vehicle, notify });
        const reminders = await remindEndingPromotions({ Vehicle, notify });
        const ranks = await recomputeRanks({ Vehicle, User });
        const provider = getProvider();
        const payments = provider
          ? await sweepPayments({
            Payment, Vehicle, provider, notify, audit, sendReceipt,
            cfg: {
              priceKes: env.PROMOTION_PRICE_KES, days: env.PROMOTION_DAYS, maxActive: env.PROMOTION_MAX_ACTIVE,
              pendingMinutes: env.PAYMENT_PENDING_MINUTES, secret: env.PAYMENT_WEBHOOK_SECRET, callbackBase: env.PAYMENT_CALLBACK_BASE_URL,
            },
          })
          : null;
        return { ...promotions, reminded: reminders.reminded, ranked: ranks.updated, payments };
      });
      if (out.ran) {
        if (out.result.cleared || out.result.reminded || (out.result.payments && out.result.payments.examined)) logger.info('Promotion expiry sweep completed', out.result);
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
