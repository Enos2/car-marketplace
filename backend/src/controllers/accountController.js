// =============================================================
// FILE: backend/src/controllers/accountController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Data rights for Rotavo Motors users.
//
//     GET  /api/account/export   Download everything the platform
//                                holds about the signed-in user as a
//                                JSON file.
//     POST /api/account/delete   Close the account and erase personal
//                                data.
//
//   Export rules:
//     - Only the signed-in user's own data. Enquiries and viewings
//       that OTHER people sent to this user are returned as counts,
//       never with the senders' contact details. The same goes for a
//       dealer's team: the people on it are a count; a team member sees
//       which dealers they belong to, not the other members.
//     - Password hashes, two-factor secrets, backup codes, session
//       tokens and internal fraud fingerprints are never included.
//     - Each collection is capped at EXPORT_LIMIT rows.
//     - Recorded in the audit log.
//     - The owner is also emailed that their data was downloaded, so a
//       stranger who got into the account cannot copy it unnoticed.
//
//   Deletion rules (every one is enforced on the server):
//     - Needs the current password AND the word DELETE typed in.
//     - If two-factor is on, this session must have passed it.
//     - Administrators cannot close their own account here.
//     - Blocked while the user has a live/pending auction, is the
//       leading bidder or winner of an unsettled auction, or has an
//       upcoming viewing. The response lists what to finish first.
//     - Cleanup runs BEFORE the account is marked deleted and every
//       step is safe to repeat, so a half-finished attempt can simply
//       be retried by the user.
//     - Erased: favourites, saved searches, notifications, one-time
//       tokens, seller verification documents, listing photos, the
//       user's name/email/phone/password/two-factor data, the contact
//       details on enquiries and viewings they made, their saved quick
//       replies, and their team links (as a dealer or as a team member).
//     - Kept (anonymised, so history stays consistent): bids,
//       auctions, audit logs, reports, and soft-deleted listings.
//     - All sessions end immediately and the account can never sign
//       in again (status "deleted").
//
//   The export and closing emails are written in the language saved on
//   the account (English or Kiswahili); the closing email is sent to the
//   address and in the language the account had BEFORE it was erased.
// =============================================================

'use strict';

const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const Vehicle = require('../models/Vehicle');
const Favorite = require('../models/Favorite');
const SavedSearch = require('../models/SavedSearch');
const Inquiry = require('../models/Inquiry');
const Viewing = require('../models/Viewing');
const Auction = require('../models/Auction');
const Bid = require('../models/Bid');
const Notification = require('../models/Notification');
const Message = require('../models/Message');
const ReplyTemplate = require('../models/ReplyTemplate');
const TeamMember = require('../models/TeamMember');
const Block = require('../models/Block');
const Review = require('../models/Review');
const OneTimeToken = require('../models/OneTimeToken');
const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { messagesFor } = require('../services/securityMessages');
const { normaliseLanguage } = require('../services/languagePrefs');
const env = require('../config/env');
const { randomToken } = require('../utils/crypto');
const sessions = require('../services/sessionService');
const imageService = require('../services/imageService');
const { buttonEmail } = require('../services/emailService');
const { supportHint } = require('../services/supportContact');
const { clearCsrfCookie } = require('../middleware/csrf');

const EXPORT_LIMIT = 2000;
const DELETE_WORD = 'DELETE';
const MAX_VEHICLES_PURGED = 1000;

// ---------- helpers ------------------------------------------
async function audit(req, userId, action, metadata = {}) {
  try {
    await AuditLog.create({
      actor: userId,
      action,
      targetType: 'user',
      targetId: userId,
      metadata,
      ip: req.ip || '',
      userAgent: (req.get('user-agent') || '').slice(0, 300),
    });
  } catch (err) {
    logger.error('Audit log write failed', { action, reason: err.message });
  }
}

/**
 * Email the owner about a sensitive action on their account, in the language saved on the account.
 * Never throws, never waits.
 * @param {string} email where to send it
 * @param {string} language 'en' or 'sw'
 * @param {'exported'|'closed'} kind
 * @param {object} details words for the message (for example { when })
 */
function tellOwner(email, language, kind, details = {}) {
  if (!email || typeof email !== 'string') return;
  try {
    const m = messagesFor(language);
    const msg = m.account[kind];
    const args = { appName: env.APP_NAME, support: supportHint(undefined, normaliseLanguage(language)), ...details };
    Promise.resolve(
      buttonEmail({
        to: email,
        subject: m.subject(env.APP_NAME),
        heading: msg.heading,
        paragraphs: [msg.detail(args), msg.advice(args)],
      })
    ).catch(() => {});
  } catch {
    /* an alert must never break the request */
  }
}

/** "2026-12-20 10:15 UTC" */
function utcStamp(date = new Date()) {
  return `${date.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
}

/** Only these viewing fields are exported for a viewing the user BOOKED. */
const OWN_VIEWING_FIELDS =
  'vehicle seller date startTime endTime location viewingType feeMinor feeCurrency bookingStatus buyerContact createdAt';

// ---------- export -------------------------------------------
const exportMyData = asyncHandler(async (req, res) => {
  const userId = req.userId;

  const [
    user, sellerProfile, vehicles, favorites, savedSearches,
    sentInquiries, receivedInquiryCount, bookedViewings, receivedViewingCount,
    bids, notifications, messages, securityEvents, replyTemplates, memberships, teamSize,
  ] = await Promise.all([
    User.findById(userId).lean(),
    SellerProfile.findOne({ user: userId }).select('-reviewedBy').lean(),
    Vehicle.find({ seller: userId })
      .setOptions({ includeDeleted: true })
      .select('-images.sha256 -images.phash -images.storageKey -flags -moderation')
      .limit(EXPORT_LIMIT)
      .lean(),
    Favorite.find({ user: userId }).select('vehicle createdAt -_id').limit(EXPORT_LIMIT).lean(),
    SavedSearch.find({ user: userId }).select('-user').limit(EXPORT_LIMIT).lean(),
    Inquiry.find({ buyer: userId }).select('vehicle name email phone message status createdAt').limit(EXPORT_LIMIT).lean(),
    Inquiry.countDocuments({ seller: userId }),
    Viewing.find({ buyer: userId }).select(OWN_VIEWING_FIELDS).limit(EXPORT_LIMIT).lean(),
    Viewing.countDocuments({ seller: userId }),
    Bid.find({ bidder: userId }).select('auction amountMinor isWinning createdAt').limit(EXPORT_LIMIT).lean(),
    Notification.find({ user: userId }).sort({ createdAt: -1 }).select('-user').limit(500).lean(),
    Message.find({ sender: userId }).sort({ createdAt: -1 }).select('inquiry senderRole body createdAt -_id').limit(EXPORT_LIMIT).lean(),
    AuditLog.find({ actor: userId }).sort({ createdAt: -1 }).select('action ip userAgent createdAt -_id').limit(500).lean(),
    ReplyTemplate.find({ owner: userId }).select('title body createdAt -_id').limit(EXPORT_LIMIT).lean(),
    TeamMember.find({ member: userId }).select('owner status acceptedAt createdAt -_id').limit(EXPORT_LIMIT).lean(),
    TeamMember.countDocuments({ owner: userId, status: { $in: ['invited', 'active'] } }),
  ]);

  if (!user) throw ApiError.unauthorized('Authentication required');

  const profile = {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    verificationStatus: user.verificationStatus,
    status: user.status,
    contactPreferences: user.contactPreferences,
    language: user.language,
    viewingAvailability: user.viewingAvailability,
    emailVerifiedAt: user.emailVerifiedAt,
    twoFactorEnabled: !!(user.mfa && user.mfa.enabled),
    passwordChangedAt: user.passwordChangedAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };

  await audit(req, userId, 'account.exported');
  tellOwner(user && user.email, user && user.language, 'exported', { when: utcStamp() });

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Disposition', `attachment; filename="rotavo-motors-data-${stamp}.json"`);
  res.json({
    exportedAt: new Date().toISOString(),
    note:
      'Enquiries and viewings that other people sent to you are listed as counts only, ' +
      'to protect their personal details. Secrets such as password hashes are never exported.',
    profile,
    sellerProfile,
    listings: vehicles,
    favourites: favorites,
    savedSearches,
    enquiriesSent: sentInquiries,
    enquiriesReceivedCount: receivedInquiryCount,
    viewingsBooked: bookedViewings,
    viewingsReceivedCount: receivedViewingCount,
    bids,
    notifications,
    messages,
    quickReplies: replyTemplates,
    teamMemberships: memberships,
    teamMembersCount: teamSize,
    securityActivity: securityEvents,
  });
});

// ---------- deletion -----------------------------------------
/**
 * What the user must finish before the account can be closed.
 * @param {*} userId
 * @param {{ AuctionModel?: object, ViewingModel?: object }} [deps] test seams
 * @returns {Promise<string[]>} human-readable reasons (empty = OK to delete)
 */
async function findDeletionBlockers(userId, deps = {}) {
  const AuctionModel = deps.AuctionModel || Auction;
  const ViewingModel = deps.ViewingModel || Viewing;

  const [runningAuction, leadingBid, upcomingViewing] = await Promise.all([
    AuctionModel.exists({ seller: userId, status: { $in: ['pending', 'live', 'ended'] } }),
    AuctionModel.exists({
      status: { $in: ['live', 'ended'] },
      $or: [{ currentBidder: userId }, { winner: userId }],
    }),
    ViewingModel.exists({
      $or: [{ buyer: userId }, { seller: userId }],
      bookingStatus: { $in: ['pending-payment', 'confirmed', 'rescheduled'] },
    }),
  ]);

  const reasons = [];
  if (runningAuction) reasons.push('You have an auction that is pending, live or waiting to be settled.');
  if (leadingBid) reasons.push('You are the leading bidder or winner of an auction that is not settled yet.');
  if (upcomingViewing) reasons.push('You have a viewing that is booked or awaiting payment. Cancel or complete it first.');
  return reasons;
}

/** Remove the user's listing photos and soft-delete every listing. Safe to repeat. */
async function eraseListings(userId) {
  const vehicles = await Vehicle.find({ seller: userId })
    .setOptions({ includeDeleted: true })
    .select('images.storageKey')
    .limit(MAX_VEHICLES_PURGED)
    .lean();

  for (const v of vehicles) {
    for (const img of v.images || []) {
      if (img.storageKey) {
        await imageService.deleteVehicleImage(img.storageKey);
      }
    }
  }

  await Vehicle.updateMany(
    { seller: userId },
    { $set: { images: [], status: 'removed', featured: false, deletedAt: new Date() } }
  );
}

const deleteMyAccount = asyncHandler(async (req, res) => {
  const { password, confirm } = req.body;

  if (confirm !== DELETE_WORD) {
    throw ApiError.badRequest(`Type ${DELETE_WORD} to confirm`).withCode('CONFIRMATION_REQUIRED');
  }

  const user = await User.findById(req.userId).select('+passwordHash');
  if (!user) throw ApiError.unauthorized('Authentication required');

  if (user.role === 'admin') {
    throw ApiError.forbidden('Administrator accounts cannot be closed here. Ask another administrator.');
  }

  const ok = await user.verifyPassword(password);
  if (!ok) {
    await audit(req, user._id, 'account.delete.failed', { reason: 'bad-password' });
    throw ApiError.forbidden('Password is incorrect').withCode('BAD_PASSWORD');
  }

  if (user.mfa && user.mfa.enabled && !(req.auth && req.auth.mfa)) {
    throw ApiError.forbidden('Two-factor authentication is required to close this account').withCode('MFA_REQUIRED');
  }

  const ownerEmail = user.email; // the erase below replaces it, so keep it for the confirmation
  const ownerLanguage = user.language;
  const blockers = await findDeletionBlockers(user._id);
  if (blockers.length > 0) {
    throw new ApiError(409, 'Finish these first, then try again', blockers, 'ACCOUNT_HAS_ACTIVE_ACTIVITY');
  }

  // ---- 1. Cleanup (idempotent, done before the account is marked) ----
  const redacted = {
    name: 'Deleted user',
    email: 'deleted@deleted.invalid',
    phone: '',
    message: '[removed: the sender closed their account]',
  };

  await eraseListings(user._id);
  await Promise.all([
    Favorite.deleteMany({ user: user._id }),
    SavedSearch.deleteMany({ user: user._id }),
    Notification.deleteMany({ user: user._id }),
    OneTimeToken.deleteMany({ user: user._id }),
    SellerProfile.deleteMany({ user: user._id }),
    Inquiry.updateMany(
      { buyer: user._id },
      {
        $set: {
          name: redacted.name,
          email: redacted.email,
          phone: redacted.phone,
          message: redacted.message,
          'meta.ipHash': '',
          'meta.userAgent': '',
        },
      }
    ),
    Inquiry.updateMany({ seller: user._id }, { $set: { sellerNotes: '' } }),
    Review.deleteMany({ $or: [{ buyer: user._id }, { seller: user._id }] }),
    Block.deleteMany({ $or: [{ blocker: user._id }, { blocked: user._id }] }),
    ReplyTemplate.deleteMany({ owner: user._id }),
    TeamMember.deleteMany({ $or: [{ owner: user._id }, { member: user._id }] }),
    Message.updateMany({ sender: user._id }, { $set: { body: '[removed: the sender closed their account]', flaggedScam: false } }),
    Viewing.updateMany(
      { buyer: user._id },
      {
        $set: {
          'buyerContact.name': redacted.name,
          'buyerContact.email': redacted.email,
          'buyerContact.phone': redacted.phone,
          'buyerContact.note': '',
        },
      }
    ),
  ]);

  // ---- 2. Erase the account itself ----------------------------------
  const now = new Date();
  user.name = redacted.name;
  user.email = `deleted-${user._id}@deleted.invalid`;
  user.phone = '';
  user.passwordHash = randomToken(48); // unknowable; hashed by the model's save hook
  user.passwordChangedAt = now;
  user.status = 'deleted';
  user.deletedAt = now;
  user.verificationStatus = 'unverified';
  user.emailVerifiedAt = null;
  user.lastLoginAt = null;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.contactPreferences = {
    allowEnquiries: false,
    showEmail: false,
    showPhone: false,
    whatsappEnabled: false,
    emailNotifications: false,
  };
  user.mfa = {
    enabled: false,
    enabledAt: null,
    secretEnc: '',
    pendingSecretEnc: '',
    lastUsedStep: 0,
    backupCodeHashes: [],
  };
  user.set('viewingAvailability', undefined);
  await user.save({ validateModifiedOnly: true });

  // ---- 3. End every session and leave a record ----------------------
  await sessions.revokeAllForUser(user._id, 'account-deleted');
  sessions.clearAuthCookies(res);
  clearCsrfCookie(res);
  await audit(req, user._id, 'account.deleted', { role: req.user.role });
  tellOwner(ownerEmail, ownerLanguage, 'closed', { when: utcStamp(now) });

  res.json({ ok: true });
});

module.exports = {
  exportMyData,
  deleteMyAccount,
  _internal: { findDeletionBlockers, tellOwner, DELETE_WORD, EXPORT_LIMIT },
};

// =============================================================
// END OF FILE: backend/src/controllers/accountController.js
// PROJECT: Rotavo Motors
// =============================================================