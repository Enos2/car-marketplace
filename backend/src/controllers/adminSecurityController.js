// =============================================================
// FILE: backend/src/controllers/adminSecurityController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Administrator security overview.
//     GET /api/admin/security
//   Counts from the append-only audit log and the session records:
//   failed sign-ins and lockouts (24 hours and 7 days), failed
//   two-factor codes, accounts locked right now, sessions ended because
//   an old token was reused, active administrators without two-factor
//   (names only), refused and completed email-address changes (24 hours), chat messages
//   flagged as possible scams (24 hours; a number only, never the text), reports still
//   open after 48 hours, listings waiting for approval, viewing payment receipts waiting for
//   review and paid promotions not refunded for over 24 hours, and seller verification
//   requests waiting over 48 hours auctions won but not settled after 7 days, auctions waiting for approval and payments held for review over 24 hours, and live auctions
//   not closed 10 minutes after their end time, open offers (pending or countered) 45 minutes past expiry and published listings
//   3 hours past expiry, and ended promotions not cleared after 45 minutes (numbers only), and the names of background jobs that have gone quiet, and whether recent emails are failing (outcome counts only), and how many accounts and listings were created in the last hour, sign-ups refused in the last hour, password-reset requests in the last hour, and two-factor switch-offs and lock-outs, refused password changes and finished password resets in the last day, and how many private records (seller verification records and account activity histories) were opened, how many audit-log or revenue downloads were made, and how many accounts were suspended and listings removed by administrators in the last day (numbers only)
//   and the five addresses with the most failed
//   sign-ins today and the five with the most password-reset requests in the last hour. Plain warnings come from services/securityOverview.js.
//   Read-only: it changes nothing. Emails and passwords are never shown.
//   getOverview() gives the same data to the daily security email (jobs/adminDigestCron.js).
// =============================================================

'use strict';

const AuditLog = require('../models/AuditLog');
const RefreshToken = require('../models/RefreshToken');
const User = require('../models/User');
const Message = require('../models/Message');
const Report = require('../models/Report');
const Vehicle = require('../models/Vehicle');
const Viewing = require('../models/Viewing');
const Payment = require('../models/Payment');
const SellerProfile = require('../models/SellerProfile');
const Auction = require('../models/Auction');
const Offer = require('../models/Offer');
const JobLock = require('../models/JobLock');
const env = require('../config/env');
const rules = require('../services/securityOverview');
const emailHealth = require('../services/emailHealth');
const asyncHandler = require('../utils/asyncHandler');

const HOUR = 3600000;

/**
 * @param {Date} [now]
 * @param {{ Report?: object, Vehicle?: object, Viewing?: object, Payment?: object, SellerProfile?: object, Auction?: object, Offer?: object, JobLock?: object, emailHealth?: object }} [extra] optional extra models; without them the "waiting" numbers are left out
 */
async function gather(now = new Date(), { Report, Vehicle, Viewing, Payment, SellerProfile, Auction, Offer, JobLock, emailHealth: emailTracker } = {}) {
  const d1 = new Date(now.getTime() - 24 * HOUR);
  const d7 = new Date(now.getTime() - 7 * 24 * HOUR);
  const h48 = new Date(now.getTime() - 48 * HOUR);
  const h24 = d1;
  const count = (action, since) => AuditLog.countDocuments({ action, createdAt: { $gte: since } });

  const [failed24h, failed7d, locked24h, mfaFailed24h, emailChangeFailed24h, emailChanged24h, scamMessages24h, lockedNow, reuseFamilies, admins, ipRows] = await Promise.all([
    count('auth.login.failed', d1),
    count('auth.login.failed', d7),
    count('auth.login.locked', d1),
    count('auth.mfa.failed', d1),
    count('auth.email.change.failed', d1),
    count('auth.email.changed', d1),
    Message.countDocuments({ flaggedScam: true, createdAt: { $gte: d1 } }),
    User.countDocuments({ lockedUntil: { $gt: now } }),
    RefreshToken.distinct('family', { revokedReason: 'reuse-detected', revokedAt: { $gte: d7 } }),
    User.find({ role: 'admin', status: 'active', 'mfa.enabled': { $ne: true } }).select('name').limit(20).lean(),
    AuditLog.aggregate([
      { $match: { action: 'auth.login.failed', createdAt: { $gte: d1 }, ip: { $ne: '' } } },
      { $group: { _id: '$ip', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
  ]);

  const reportsWaiting = Report ? await Report.countDocuments({ status: 'open', createdAt: { $lte: h48 } }) : 0;
  const listingsWaiting = Vehicle ? await Vehicle.countDocuments({ status: 'pending', updatedAt: { $lte: h24 } }) : 0;
  const receiptsWaiting = Viewing
    ? await Viewing.countDocuments({ 'receipt.reviewStatus': 'pending', 'receipt.pendingSince': { $lte: h24 } })
    : 0;
  const refundsWaiting = Payment
    ? await Payment.countDocuments({ status: 'paid', activation: 'not_applied', refundedAt: null, paidAt: { $lte: h24 } })
    : 0;

  // Seller verification requests still pending after 48 hours (a number only).
  let verificationsWaiting = 0;
  if (SellerProfile) {
    const rows = await SellerProfile.find({ 'verification.submittedAt': { $ne: null, $lte: h48 } }).select('user').limit(500).lean();
    const ids = (rows || []).map((r) => r.user).filter(Boolean);
    if (ids.length) verificationsWaiting = await User.countDocuments({ _id: { $in: ids }, verificationStatus: 'pending' });
  }

  // Auctions that ended with a winner more than 7 days ago and were never settled (a number only).
  const auctionsUnsettled = Auction
    ? await Auction.countDocuments({ status: 'ended', winner: { $ne: null }, endsAt: { $lte: new Date(now.getTime() - 7 * 24 * HOUR) } })
    : 0;

  // Auctions waiting for approval and payments held for review, both over 24 hours (numbers only).
  const auctionsWaiting = Auction ? await Auction.countDocuments({ status: 'pending', updatedAt: { $lte: h24 } }) : 0;
  const paymentsReview = Payment ? await Payment.countDocuments({ status: 'review', updatedAt: { $lte: h24 } }) : 0;

  // Live auctions that should have been closed over 10 minutes ago (a number only; shows the auction job is stuck).
  const auctionsOverdue = Auction
    ? await Auction.countDocuments({ status: 'live', endsAt: { $lte: new Date(now.getTime() - 10 * 60000) } })
    : 0;

  // Offers and listings that should have been closed by their expiry jobs (numbers only; shows a job is stuck).
  const offersOverdue = Offer
    ? await Offer.countDocuments({ open: true, expiresAt: { $lte: new Date(now.getTime() - 45 * 60000) } })
    : 0;
  const listingsOverdue = Vehicle
    ? await Vehicle.countDocuments({ status: 'published', expiresAt: { $lte: new Date(now.getTime() - 3 * HOUR) } })
    : 0;

  // Promotions whose days ran out over 45 minutes ago and were not cleared (a number only).
  const promotionsOverdue = Vehicle
    ? await Vehicle.countDocuments({ promotedUntil: { $ne: null, $lte: new Date(now.getTime() - 45 * 60000) } })
    : 0;

  // Jobs that have run before but have gone quiet (names only). Each job records lastRunAt on its lock row every run.
  let silentJobs = [];
  if (JobLock) {
    const locks = await JobLock.find({ name: { $in: ['viewing-sweep', 'seller-digest', 'buyer-digest'] } }).select('name lastRunAt updatedAt').lean();
    silentJobs = rules.silentJobs(locks, now, {
      viewingSweepEnabled: env.VIEWING_SWEEP_ENABLED,
      viewingSweepMinutes: env.VIEWING_SWEEP_INTERVAL_MINUTES,
      sellerDigestEnabled: process.env.SELLER_DIGEST_ENABLED !== 'false',
      buyerDigestEnabled: process.env.BUYER_DIGEST_ENABLED !== 'false',
    });
  }

  // New accounts and new listings in the last hour (numbers only; a sudden burst means automatic sign-ups or spam). Accounts are counted from the sign-up entries of the audit log.
  const h1 = new Date(now.getTime() - HOUR);
  const signups1h = await count('auth.register', h1);
  const signupsRefused1h = await count('auth.register.refused', h1);
  const resetRequests1h = await count('auth.password.reset.requested', h1);
  const mfaDisabled24h = await count('auth.mfa.disabled', d1);
  const mfaLocked24h = await count('auth.mfa.locked', d1);
  const passwordChangeFailed24h = await count('auth.password.change.failed', d1);
  const resetsCompleted24h = await count('auth.password.reset', d1);
  const recordsViewed24h = (await count('verification.viewed', d1)) + (await count('user.activity.viewed', d1));
  const adminExports24h = (await count('audit.exported', d1)) + (await count('admin.revenue.export', d1));
  const suspensions24h = await count('user.suspend', d1);
  const removals24h = await count('vehicle.remove', d1);
  const resetIpRows = await AuditLog.aggregate([
    { $match: { action: 'auth.password.reset.requested', createdAt: { $gte: h1 }, ip: { $ne: '' } } },
    { $group: { _id: '$ip', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 5 },
  ]);
  const listings1h = Vehicle ? await Vehicle.countDocuments({ createdAt: { $gte: h1 }, deletedAt: null }) : 0;

  // How real email delivery has gone since this server started (outcomes only, never addresses).
  const email = emailTracker ? emailTracker.snapshot() : null;
  const emailFailing = !!(email && email.failing);

  const data = {
    failed24h, failed7d, locked24h, mfaFailed24h, emailChangeFailed24h, emailChanged24h, scamMessages24h, reportsWaiting, listingsWaiting, receiptsWaiting, refundsWaiting, verificationsWaiting, auctionsUnsettled, auctionsWaiting, paymentsReview, auctionsOverdue, offersOverdue, listingsOverdue, promotionsOverdue, silentJobs, emailFailing, signups1h, listings1h, signupsRefused1h, resetRequests1h, mfaDisabled24h, mfaLocked24h, passwordChangeFailed24h, resetsCompleted24h, recordsViewed24h, adminExports24h, suspensions24h, removals24h, emailSent: email ? email.sent : 0, emailFailed: email ? email.failed : 0, lockedNow,
    reuseFamilies7d: Array.isArray(reuseFamilies) ? reuseFamilies.length : 0,
    adminsWithoutMfa: admins.map((a) => ({ _id: a._id, name: a.name })),
    topIps: rules.cleanTopIps(ipRows),
    topResetIps: rules.cleanTopIps(resetIpRows),
  };
  return { ...data, warnings: rules.buildWarnings(data), generatedAt: now };
}

/** The full overview with every model, for the daily security email (jobs/adminDigestCron.js). */
function getOverview(now = new Date()) {
  return gather(now, { Report, Vehicle, Viewing, Payment, SellerProfile, Auction, Offer, JobLock, emailHealth });
}

const getSecurityOverview = asyncHandler(async (req, res) => {
  res.json({ data: await gather(new Date(), { Report, Vehicle, Viewing, Payment, SellerProfile, Auction, Offer, JobLock, emailHealth }) });
});

module.exports = { getSecurityOverview, getOverview, _internal: { gather } };

// =============================================================
// END OF FILE: backend/src/controllers/adminSecurityController.js
// PROJECT: Rotavo Motors
// =============================================================