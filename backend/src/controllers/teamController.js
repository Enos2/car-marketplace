// =============================================================
// FILE: backend/src/controllers/teamController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Dealer team accounts. The owner invites staff by email, sees
//   and removes them; an invited seller accepts with the emailed
//   single-use token. Accepting requires the signed-in account's
//   email to match the invited address.
// =============================================================

'use strict';

const TeamMember = require('../models/TeamMember');
const User = require('../models/User');
const team = require('../services/teamService');
const audit = require('../services/auditService');
const { buttonEmail } = require('../services/emailService');
const { notify } = require('../services/notificationService');
const { randomToken, sha256Hex } = require('../utils/crypto');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const logger = require('../utils/logger');

function toPublic(m) {
  return {
    id: String(m._id),
    email: m.invitedEmail,
    status: m.status,
    expiresAt: m.expiresAt || null,
    acceptedAt: m.acceptedAt || null,
    createdAt: m.createdAt,
  };
}

/** GET /api/team : the owner's staff and pending invites. */
const listTeam = asyncHandler(async (req, res) => {
  const rows = await TeamMember.find({ owner: req.userId, status: { $ne: 'removed' } })
    .sort({ createdAt: -1 })
    .limit(team.MAX_MEMBERS * 3)
    .lean();
  res.json({ data: rows.map(toPublic), limit: team.MAX_MEMBERS });
});

/** GET /api/team/memberships : the dealers the signed-in user works for. */
const listMemberships = asyncHandler(async (req, res) => {
  const rows = await TeamMember.find({ member: req.userId, status: 'active' }).populate('owner', 'name').lean();
  res.json({
    data: rows
      .filter((r) => r.owner)
      .map((r) => ({ membershipId: String(r._id), dealerId: String(r.owner._id || r.owner.id), name: r.owner.name || '' })),
  });
});

/** POST /api/team/invite { email } */
const invite = asyncHandler(async (req, res) => {
  const email = team.normalizeEmail(req.body && req.body.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw ApiError.badRequest('Enter a valid email address');
  }
  if (req.user.email && email === String(req.user.email).toLowerCase()) {
    throw ApiError.badRequest('You are already the owner of this account');
  }

  const taken = await TeamMember.countDocuments({ owner: req.userId, status: { $in: ['invited', 'active'] } });
  const existing = await TeamMember.findOne({ owner: req.userId, invitedEmail: email, status: { $in: ['invited', 'active'] } });
  if (existing && existing.status === 'active') throw ApiError.badRequest('This person is already on your team');
  if (!existing && taken >= team.MAX_MEMBERS) {
    throw ApiError.badRequest(`A team can have at most ${team.MAX_MEMBERS} people`);
  }

  const raw = randomToken(32);
  const fields = {
    tokenHash: sha256Hex(raw),
    expiresAt: new Date(Date.now() + team.INVITE_DAYS * 24 * 60 * 60 * 1000),
  };
  let doc;
  if (existing) {
    Object.assign(existing, fields);
    doc = await existing.save();
  } else {
    doc = await TeamMember.create({ owner: req.userId, invitedEmail: email, status: 'invited', ...fields });
  }

  try {
    await buttonEmail({
      to: email,
      subject: `${req.user.name || 'A dealer'} invited you to join their team on ${env.APP_NAME}`,
      heading: 'You have been invited to a dealer team',
      paragraphs: [
        `${req.user.name || 'A dealer'} would like you to help manage their car listings on ${env.APP_NAME}.`,
        `Sign in with a seller account that uses this email address, then accept. The invitation expires in ${team.INVITE_DAYS} days.`,
      ],
      ctaLabel: 'Accept invitation',
      ctaUrl: `${env.APP_URL}/team/accept?token=${raw}`,
      footnote: 'If you did not expect this, ignore this email. Nothing happens until you accept.',
    });
  } catch (err) {
    logger.error('Team invite email failed', { reason: err.message });
  }

  await audit.record(req, { actor: req.userId, action: 'team.invite', targetType: 'team', targetId: doc._id, metadata: { email } });
  res.status(201).json({ data: toPublic(doc) });
});

/** POST /api/team/accept { token } */
const accept = asyncHandler(async (req, res) => {
  const token = req.body && req.body.token;
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    throw ApiError.badRequest('This invitation is not valid or has expired');
  }
  const found = await TeamMember.findOne({
    tokenHash: sha256Hex(token),
    status: 'invited',
    expiresAt: { $gt: new Date() },
  });
  if (!found || team.normalizeEmail(req.user.email) !== found.invitedEmail) {
    // Same message either way, so the token cannot be used to probe addresses.
    throw ApiError.badRequest('This invitation is not valid or has expired');
  }
  if (String(found.owner) === String(req.userId)) {
    throw ApiError.badRequest('This invitation is not valid or has expired');
  }

  const updated = await TeamMember.findOneAndUpdate(
    { _id: found._id, status: 'invited' },
    { $set: { status: 'active', member: req.userId, acceptedAt: new Date(), tokenHash: null, expiresAt: null } },
    { new: true }
  );
  if (!updated) throw ApiError.badRequest('This invitation is not valid or has expired');

  await audit.record(req, { actor: req.userId, action: 'team.accept', targetType: 'team', targetId: updated._id, metadata: { owner: String(updated.owner) } });
  await notify(updated.owner, {
    type: 'system',
    title: 'New team member',
    body: `${req.user.name || updated.invitedEmail} accepted your invitation.`,
    link: '/seller/team',
  });
  res.json({ data: toPublic(updated) });
});

/** DELETE /api/team/:id : cancel an invite or remove staff (owner), or leave a team (the member). */
const remove = asyncHandler(async (req, res) => {
  const row = await TeamMember.findById(req.params.id);
  if (!row || row.status === 'removed') throw ApiError.notFound('Team member not found');
  const isOwner = String(row.owner) === String(req.userId);
  const isSelf = row.member && String(row.member) === String(req.userId);
  if (!isOwner && !isSelf) throw ApiError.notFound('Team member not found');

  const done = await TeamMember.findOneAndUpdate(
    { _id: row._id, status: { $ne: 'removed' } },
    { $set: { status: 'removed', removedAt: new Date(), tokenHash: null, expiresAt: null } },
    { new: true }
  );
  if (!done) throw ApiError.notFound('Team member not found');
  await audit.record(req, {
    actor: req.userId,
    action: isOwner ? 'team.remove' : 'team.leave',
    targetType: 'team',
    targetId: row._id,
    metadata: { owner: String(row.owner) },
  });
  res.json({ data: toPublic(done) });
});

module.exports = { listTeam, listMemberships, invite, accept, remove, _internal: { toPublic } };

// =============================================================
// END OF FILE: backend/src/controllers/teamController.js
// PROJECT: Rotavo Motors
// =============================================================
