// =============================================================
// FILE: backend/src/controllers/adminController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Admin moderation endpoints for Rotavo Motors. Every write
//   action is recorded in the append-only AuditLog.
//
//   Moderation rules:
//     - A listing can only move along the transitions in
//       VEHICLE_TRANSITIONS. For example a draft can never be
//       "approved" and a removed listing can only be restored.
//     - Reject, remove and restore need a written reason (checked
//       by the validators and again here).
//     - The seller is notified of every decision with its reason.
//     - Suspending an account immediately ends all of its sessions.
//     - The person is emailed when their account is suspended or switched
//       back on, in the language saved on their account. The administrator's
//       reason is never put in that email (it may come from a report, and
//       reporters are never revealed).
//     - Administrators cannot suspend administrators or themselves.
//     - An account the owner has closed ("deleted") cannot be
//       reactivated; its personal data is already erased.
//     - The user list can be filtered by role, status, ?locked=1 (locked out
//       of signing in now) and ?q= (2 to 60 characters, matched inside the name
//       or email; escaped first); each row says "locked" true or false, never
//       the time. It is paged (?page=).
//     - The audit log list takes the same filter as its CSV download (action
//       prefix and a day range) and is paged (?page=).
//     - The listing queue can be filtered (?risk=high|medium) and
//       sorted (?sort=risk) by the advisory risk score, and the
//       dashboard counts high-risk listings. The score never blocks
//       anything; a moderator decides.
//     - When a listing goes live (approve or restore), buyers whose
//       saved searches match are alerted (alertService, best-effort).
//     - Search text is escaped before it becomes a regular
//       expression, so it cannot be used for ReDoS.
// =============================================================

'use strict';

const mongoose = require('mongoose');
const Vehicle = require('../models/Vehicle');
const User = require('../models/User');
const Report = require('../models/Report');
const Inquiry = require('../models/Inquiry');
const Auction = require('../models/Auction');
const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const env = require('../config/env');
const { expiryFrom } = require('../services/listingLifecycleService');
const { notify } = require('../services/notificationService');
const sessions = require('../services/sessionService');
const { buttonEmail } = require('../services/emailService');
const { supportHint } = require('../services/supportContact');
const { messagesFor } = require('../services/securityMessages');
const { languageOf } = require('../services/languagePrefs');
const { notifyMatchingSavedSearches } = require('../services/alertService');
const { buildFilter: auditFilter } = require('../services/auditCsv');

// Which source states each action may start from.
const VEHICLE_TRANSITIONS = {
  approve: ['pending'],
  reject: ['pending'],
  remove: ['draft', 'pending', 'approved', 'published', 'reserved', 'sold', 'rejected', 'expired'],
  restore: ['removed'],
  feature: ['published'],
  unfeature: ['published', 'reserved', 'sold', 'removed', 'pending', 'approved', 'draft', 'rejected'],
};

const REASON_REQUIRED = ['reject', 'remove', 'restore'];

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function one(value, max = 100) {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

async function writeAudit(req, action, targetType, targetId, metadata = {}) {
  await AuditLog.create({
    actor: req.userId,
    action,
    targetType,
    targetId,
    metadata,
    ip: req.ip || '',
    userAgent: (req.get('user-agent') || '').slice(0, 300),
  });
}

// ---------- dashboard ----------------------------------------

const dashboard = asyncHandler(async (req, res) => {
  const [
    pending, published, sold, users, openReports, newInquiries, featured,
    pendingAuctions, flaggedListings, highRiskListings,
  ] = await Promise.all([
    Vehicle.countDocuments({ status: 'pending' }),
    Vehicle.countDocuments({ status: 'published' }),
    Vehicle.countDocuments({ status: 'sold' }),
    User.countDocuments({ status: 'active' }),
    Report.countDocuments({ status: 'open' }),
    Inquiry.countDocuments({ status: 'new' }),
    Vehicle.countDocuments({ featured: true, status: 'published' }),
    Auction.countDocuments({ status: 'pending' }),
    Vehicle.countDocuments({ 'flags.duplicateImage': true, status: { $in: ['pending', 'published'] } }),
    Vehicle.countDocuments({ 'flags.riskLevel': 'high', status: { $in: ['pending', 'published'] } }),
  ]);
  res.json({
    data: {
      pending, published, sold, users, openReports, newInquiries, featured,
      pendingAuctions, flaggedListings, highRiskListings,
    },
  });
});

// ---------- listings -----------------------------------------

const listListings = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = {};

  const includeDeleted = one(req.query.includeDeleted) === 'true';
  if (includeDeleted) filter.deletedAt = { $ne: null };

  const status = one(req.query.status, 20);
  if (status) filter.status = status;
  if (one(req.query.featured) === 'true') filter.featured = true;
  if (one(req.query.featured) === 'false') filter.featured = false;
  if (one(req.query.flagged) === 'true') filter['flags.duplicateImage'] = true;

  // ?risk=high -> high only; ?risk=medium -> medium and high.
  const risk = one(req.query.risk, 10);
  if (risk === 'high') filter['flags.riskLevel'] = 'high';
  if (risk === 'medium') filter['flags.riskLevel'] = { $in: ['medium', 'high'] };

  const q = one(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ make: rx }, { model: rx }];
  }

  // ?sort=risk puts the riskiest listings first so they get looked at first.
  const sort = one(req.query.sort, 10) === 'risk'
    ? { 'flags.riskScore': -1, createdAt: -1 }
    : { createdAt: -1 };

  const query = Vehicle.find(filter)
    .sort(sort)
    .skip(p.skip)
    .limit(p.limit)
    .populate('seller', 'name email role verificationStatus')
    .lean();

  if (includeDeleted) query.setOptions({ includeDeleted: true });

  const [items, total] = await Promise.all([query, Vehicle.countDocuments(filter)]);
  res.json(paginatedResponse(items, total, p));
});

const moderateVehicle = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';

  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  if (!VEHICLE_TRANSITIONS[action]) throw ApiError.badRequest('Unknown action');
  if (REASON_REQUIRED.includes(action) && reason.length < 5) {
    throw ApiError.badRequest('A reason of at least 5 characters is required');
  }

  // 'restore' must be able to find soft-deleted listings.
  const vehicle = await Vehicle.findOne({ _id: id }).setOptions({ includeDeleted: true });
  if (!vehicle) throw ApiError.notFound('Vehicle not found');

  if (!VEHICLE_TRANSITIONS[action].includes(vehicle.status)) {
    throw ApiError.conflict(
      `A ${vehicle.status} listing cannot be "${action}"d. Refresh the page and check its current state.`
    );
  }

  const previousStatus = vehicle.status;
  let sellerNote = null;

  switch (action) {
    case 'approve':
      vehicle.status = 'published';
      vehicle.publishedAt = new Date();
      vehicle.expiresAt = expiryFrom(vehicle.publishedAt, env.LISTING_LIFETIME_DAYS);
      vehicle.expiryReminderSentAt = null;
      vehicle.renewalCount = 0;
      sellerNote = {
        type: 'listing.approved',
        title: 'Your listing is live',
        body: `${vehicle.year} ${vehicle.make} ${vehicle.model} was approved and is now visible to buyers.`,
      };
      break;
    case 'reject':
      vehicle.status = 'rejected';
      sellerNote = {
        type: 'listing.rejected',
        title: 'Your listing needs changes',
        body: `${vehicle.year} ${vehicle.make} ${vehicle.model} was not approved. Reason: ${reason}`,
      };
      break;
    case 'remove':
      vehicle.status = 'removed';
      vehicle.deletedAt = new Date();
      vehicle.featured = false;
      sellerNote = {
        type: 'listing.removed',
        title: 'Your listing was removed',
        body: `${vehicle.year} ${vehicle.make} ${vehicle.model} was removed. Reason: ${reason}`,
      };
      break;
    case 'restore':
      vehicle.status = 'published';
      vehicle.deletedAt = null;
      vehicle.publishedAt = new Date();
      vehicle.expiresAt = expiryFrom(vehicle.publishedAt, env.LISTING_LIFETIME_DAYS);
      vehicle.expiryReminderSentAt = null;
      break;
    case 'feature':
      vehicle.featured = true;
      break;
    case 'unfeature':
      vehicle.featured = false;
      break;
    default:
      throw ApiError.badRequest('Unknown action');
  }

  vehicle.moderation = {
    reviewedBy: req.userId,
    reviewedAt: new Date(),
    reason,
  };

  await vehicle.save();
  await writeAudit(req, `vehicle.${action}`, 'vehicle', vehicle._id, {
    reason,
    from: previousStatus,
    to: vehicle.status,
  });

  if (sellerNote) {
    notify(vehicle.seller, { ...sellerNote, link: '/seller/listings' });
  }

  // The listing just went live: tell buyers whose saved searches match.
  // Not awaited on purpose; it is best-effort and must not slow moderation.
  if (vehicle.status === 'published' && previousStatus !== 'published') {
    notifyMatchingSavedSearches(vehicle);
  }

  res.json({ data: vehicle });
});

// ---------- users --------------------------------------------

const listUsers = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = {};
  const role = one(req.query.role, 20);
  const status = one(req.query.status, 20);
  if (role) filter.role = role;
  if (status) filter.status = status;
  // ?locked=1 lists only accounts locked out of signing in right now.
  const now = new Date();
  if (one(req.query.locked, 5) === '1') filter.lockedUntil = { $gt: now };
  // ?q= looks inside the name and the email. Too short a search (1 character) is ignored.
  const q = one(req.query.q, 60);
  if (q.length >= 2) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const [rows, total] = await Promise.all([
    User.find(filter)
      .select('-tokenVersion -failedLoginAttempts -lastFailedAt')
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .lean(),
    User.countDocuments(filter),
  ]);
  // The lock time itself stays private; the list only says whether the account is locked now.
  const items = rows.map(({ lockedUntil, ...u }) => ({ ...u, locked: Boolean(lockedUntil && new Date(lockedUntil) > now) }));
  res.json(paginatedResponse(items, total, p));
});

/**
 * Tell a person their account was suspended or switched back on, in the
 * language saved on their account. The administrator's reason is NEVER
 * included: it may come from a report and must not reveal who reported.
 * Never throws, never waits.
 */
function emailStatusChange(user, status) {
  if (!user || typeof user.email !== 'string' || !user.email) return;
  try {
    const language = languageOf(user);
    const m = messagesFor(language);
    const msg = m.notice[status === 'suspended' ? 'suspended' : 'reactivated'];
    Promise.resolve(
      buttonEmail({
        to: user.email,
        subject: m.notice.subject(env.APP_NAME),
        heading: msg.heading,
        paragraphs: msg.paragraphs({ appName: env.APP_NAME, support: supportHint(undefined, language) }),
      })
    ).catch(() => {});
  } catch {
    /* a notice must never break the admin action */
  }
}

const setUserStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';

  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  if (String(id) === String(req.userId)) {
    throw ApiError.badRequest('Cannot change your own status');
  }
  if (status === 'suspended' && reason.length < 5) {
    throw ApiError.badRequest('A reason of at least 5 characters is required to suspend an account');
  }

  const user = await User.findById(id);
  if (!user) throw ApiError.notFound('User not found');
  if (user.role === 'admin') {
    throw ApiError.forbidden('Administrator accounts cannot be suspended from here');
  }
  if (user.status === 'deleted') {
    throw ApiError.conflict('This account was closed by its owner and cannot be changed');
  }

  user.status = status;
  await user.save({ validateModifiedOnly: true });

  if (status === 'suspended') {
    // End every session right now: bump the token version so live
    // access tokens stop working, and revoke all refresh tokens.
    await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
    await sessions.revokeAllForUser(user._id, 'admin');
  }

  await writeAudit(
    req,
    `user.${status === 'suspended' ? 'suspend' : 'reactivate'}`,
    'user',
    user._id,
    { reason }
  );
  emailStatusChange(user, status);

  res.json({ data: user.toJSON() });
});

// ---------- reports ------------------------------------------

const listReports = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  const filter = {};
  const status = one(req.query.status, 20);
  if (status) filter.status = status;

  const [items, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).lean(),
    Report.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items, total, p));
});

const resolveReport = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) throw ApiError.badRequest('Invalid id');
  const allowed = Report.schema.path('status').enumValues;
  if (!allowed.includes(status)) throw ApiError.badRequest('Unknown report status');

  const report = await Report.findById(id);
  if (!report) throw ApiError.notFound('Report not found');

  report.status = status;
  report.resolution = {
    handledBy: req.userId,
    handledAt: new Date(),
    notes: notes || '',
  };
  await report.save();

  await writeAudit(req, `report.${status}`, 'report', report._id, { notes });
  res.json({ data: report });
});

// ---------- audit log ----------------------------------------

const listAuditLogs = asyncHandler(async (req, res) => {
  const p = parsePagination(req.query);
  // Same filter as the CSV download: action starts with the text, and an optional
  // day range (?from= and ?to=, YYYY-MM-DD). A bad date is a 400, never ignored.
  const filter = auditFilter({ action: req.query.action, from: req.query.from, to: req.query.to });

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate('actor', 'name email role')
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  res.json(paginatedResponse(items, total, p));
});

module.exports = {
  dashboard,
  listListings,
  moderateVehicle,
  listUsers,
  setUserStatus,
  listReports,
  resolveReport,
  listAuditLogs,
  VEHICLE_TRANSITIONS,
};

// =============================================================
// END OF FILE: backend/src/controllers/adminController.js
// PROJECT: Rotavo Motors
// =============================================================