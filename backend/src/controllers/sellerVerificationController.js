// =============================================================
// FILE: backend/src/controllers/sellerVerificationController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A seller asks to become a "Verified seller".
//     GET  /api/sellers/me/verification   current status (ID masked)
//     POST /api/sellers/me/verification   send details for review
//   The rules live in services/sellerVerificationService.js. The ID
//   number is stored encrypted and is never returned by these routes.
// =============================================================

'use strict';

const User = require('../models/User');
const SellerProfile = require('../models/SellerProfile');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const audit = require('../services/auditService');
const svc = require('../services/sellerVerificationService');

function view(user, profile) {
  const v = (profile && profile.verification) || {};
  return {
    status: user.verificationStatus,
    legalName: v.legalName || '',
    idMasked: svc.maskId(v.nationalIdLast3),
    businessRegNumber: v.businessRegNumber || '',
    submittedAt: v.submittedAt || null,
    reviewedAt: v.reviewedAt || null,
    // Only meaningful after a decision; tells the seller what to fix.
    decisionReason: user.verificationStatus === 'rejected' ? v.decisionReason || '' : '',
  };
}

const getMyVerification = asyncHandler(async (req, res) => {
  const profile = await SellerProfile.findOne({ user: req.userId }).lean();
  res.json({ data: view(req.user, profile) });
});

const submitMyVerification = asyncHandler(async (req, res) => {
  svc.assertCanSubmit(req.user.verificationStatus);

  const profile = await SellerProfile.findOne({ user: req.userId }).select('sellerType').lean();
  const sellerType = (profile && profile.sellerType) || 'private';

  const result = svc.validateSubmission(req.body, sellerType);
  if (!result.ok) throw ApiError.badRequest('Please correct the highlighted details', result.errors);
  const { legalName, nationalId, businessRegNumber } = result.value;

  const updated = await SellerProfile.findOneAndUpdate(
    { user: req.userId },
    {
      $set: {
        'verification.legalName': legalName,
        'verification.businessRegNumber': businessRegNumber,
        'verification.submittedAt': new Date(),
        'verification.decisionReason': '',
        'verification.reviewedBy': null,
        'verification.reviewedAt': null,
        ...Object.fromEntries(Object.entries(svc.sealIdentity(nationalId)).map(([k, val]) => [`verification.${k}`, val])),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).lean();

  // Atomic guard: only move from unverified/rejected, so two quick
  // submissions (or a submit racing an approval) cannot overwrite a decision.
  const moved = await User.findOneAndUpdate(
    { _id: req.userId, verificationStatus: { $in: ['unverified', 'rejected'] } },
    { $set: { verificationStatus: 'pending' } },
    { new: true }
  );
  if (!moved) throw ApiError.conflict('Your verification is already being reviewed').withCode('VERIFICATION_PENDING');

  await audit.record(req, {
    actor: req.userId,
    action: 'verification.submitted',
    targetType: 'user',
    targetId: req.userId,
    metadata: { sellerType },
  });

  res.status(201).json({ data: view(moved, updated) });
});

module.exports = { getMyVerification, submitMyVerification, view };

// =============================================================
// END OF FILE: backend/src/controllers/sellerVerificationController.js
// =============================================================
