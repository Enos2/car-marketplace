// =============================================================
// FILE: backend/src/controllers/adminVerificationController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Administrator side of seller verification.
//     GET   /api/admin/verifications?status=pending   the queue
//     GET   /api/admin/verifications/:id               one case (full ID)
//     PATCH /api/admin/verifications/:id               approve | reject | revoke
//   :id is the seller's USER id.
//
//   The queue never shows ID numbers. Opening one case decrypts the
//   ID and is written to the audit log ("verification.viewed"), so
//   there is a record of who looked at personal data. An admin cannot
//   review their own request. Every decision is audited and the seller
//   is notified.
// =============================================================

'use strict';

const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const Vehicle = require('../models/Vehicle');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { parsePagination, paginatedResponse } = require('../utils/pagination');
const audit = require('../services/auditService');
const svc = require('../services/sellerVerificationService');
const { notify } = require('../services/notificationService');

const QUEUE_STATUSES = ['pending', 'verified', 'rejected'];

const listVerifications = asyncHandler(async (req, res) => {
  const status = QUEUE_STATUSES.includes(req.query.status) ? req.query.status : 'pending';
  const p = parsePagination(req.query);
  const filter = { role: 'seller', verificationStatus: status };

  const [users, total] = await Promise.all([
    User.find(filter).sort({ updatedAt: 1 }).skip(p.skip).limit(p.limit)
      .select('name email emailVerifiedAt verificationStatus createdAt').lean(),
    User.countDocuments(filter),
  ]);
  const ids = users.map((u) => u._id);

  const [profiles, listingCounts] = await Promise.all([
    SellerProfile.find({ user: { $in: ids } }).select('+verification.identityHash').lean(),
    Vehicle.aggregate([{ $match: { seller: { $in: ids } } }, { $group: { _id: '$seller', n: { $sum: 1 } } }]),
  ]);
  const profileBy = new Map(profiles.map((pr) => [String(pr.user), pr]));
  const countBy = new Map(listingCounts.map((c) => [String(c._id), c.n]));

  // Is the same ID number used by another seller account?
  const hashes = profiles.map((pr) => pr.verification && pr.verification.identityHash).filter(Boolean);
  const sameHash = hashes.length
    ? await SellerProfile.aggregate([
        { $match: { 'verification.identityHash': { $in: hashes } } },
        { $group: { _id: '$verification.identityHash', n: { $sum: 1 } } },
      ])
    : [];
  const dupHashes = new Set(sameHash.filter((h) => h.n > 1).map((h) => h._id));

  const data = users.map((u) => {
    const pr = profileBy.get(String(u._id)) || {};
    const v = pr.verification || {};
    return {
      userId: u._id,
      name: u.name,
      email: u.email,
      emailVerified: !!u.emailVerifiedAt,
      status: u.verificationStatus,
      sellerType: pr.sellerType || 'private',
      legalName: v.legalName || '',
      idMasked: svc.maskId(v.nationalIdLast3),
      businessRegNumber: v.businessRegNumber || '',
      submittedAt: v.submittedAt || null,
      listingCount: countBy.get(String(u._id)) || 0,
      duplicateIdentity: !!v.identityHash && dupHashes.has(v.identityHash),
    };
  });

  res.json(paginatedResponse(data, total, p));
});

const getVerification = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: 'seller' })
    .select('name email emailVerifiedAt verificationStatus createdAt').lean();
  if (!user) throw ApiError.notFound('Seller not found');

  const profile = await SellerProfile.findOne({ user: user._id })
    .select('+verification.nationalIdEnc +verification.identityHash').lean();
  const v = (profile && profile.verification) || {};
  if (!v.nationalIdEnc) throw ApiError.notFound('This seller has not submitted details');

  let nationalId = '';
  try {
    nationalId = svc.openIdentity(v.nationalIdEnc);
  } catch {
    throw ApiError.internal('Stored ID could not be read (the encryption key may have changed)');
  }

  const others = v.identityHash
    ? await SellerProfile.find({ 'verification.identityHash': v.identityHash, user: { $ne: user._id } })
        .select('user').lean()
    : [];

  await audit.record(req, {
    actor: req.userId,
    action: 'verification.viewed',
    targetType: 'user',
    targetId: user._id,
    metadata: { piiViewed: ['nationalId'] },
  });

  res.json({
    data: {
      userId: user._id,
      name: user.name,
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
      status: user.verificationStatus,
      sellerType: profile.sellerType,
      businessName: profile.businessName,
      legalName: v.legalName || '',
      nationalId,
      businessRegNumber: v.businessRegNumber || '',
      submittedAt: v.submittedAt || null,
      reviewedAt: v.reviewedAt || null,
      decisionReason: v.decisionReason || '',
      notes: v.notes || '',
      otherAccountsWithSameId: others.map((o) => o.user),
    },
  });
});

const NOTICE = {
  approve: { type: 'verification.approved', title: 'You are now a verified seller', body: 'Your details were checked and a Verified badge now shows on your profile and listings.' },
  reject: { type: 'verification.rejected', title: 'Verification not approved' },
  revoke: { type: 'verification.revoked', title: 'Your verified status was removed' },
};

const reviewVerification = asyncHandler(async (req, res) => {
  const { action } = req.body;
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : undefined;

  if (String(req.params.id) === String(req.userId)) {
    throw ApiError.forbidden('You cannot review your own verification');
  }

  const user = await User.findOne({ _id: req.params.id, role: 'seller' }).select('name verificationStatus').lean();
  if (!user) throw ApiError.notFound('Seller not found');

  const from = user.verificationStatus;
  const to = svc.nextStatus(from, action);

  // Atomic: only change if the status is still what the admin saw.
  const changed = await User.findOneAndUpdate(
    { _id: user._id, verificationStatus: from },
    { $set: { verificationStatus: to } },
    { new: true }
  );
  if (!changed) throw ApiError.conflict('This case was just changed by someone else. Reload and try again.').withCode('INVALID_TRANSITION');

  const set = {
    'verification.reviewedBy': req.userId,
    'verification.reviewedAt': new Date(),
    'verification.decisionReason': action === 'approve' ? '' : reason,
  };
  if (notes !== undefined) set['verification.notes'] = notes;
  await SellerProfile.updateOne({ user: user._id }, { $set: set });

  await audit.record(req, {
    actor: req.userId,
    action: `verification.${action}`,
    targetType: 'user',
    targetId: user._id,
    metadata: { from, to, reason },
  });

  const n = NOTICE[action];
  await notify(user._id, {
    type: n.type,
    title: n.title,
    body: n.body || reason,
    link: '/seller/verification',
  });

  res.json({ data: { userId: user._id, status: to } });
});

module.exports = { listVerifications, getVerification, reviewVerification };

// =============================================================
// END OF FILE: backend/src/controllers/adminVerificationController.js
// =============================================================
