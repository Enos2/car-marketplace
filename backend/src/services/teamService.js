// =============================================================
// FILE: backend/src/services/teamService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Rules for dealer team accounts. Staff may create and edit the
//   dealer's listings, upload photos, submit for review and change
//   the sale status. They may NOT promote or delete listings, touch
//   payments, offers, the profile or the team itself: those stay
//   with the owner (and administrators).
// =============================================================

'use strict';

const TeamMember = require('../models/TeamMember');
const ApiError = require('../utils/ApiError');

const MAX_MEMBERS = 10;
const INVITE_DAYS = 7;

/** True when `userId` is an active staff member of dealer `ownerId`. */
async function isActiveMember(ownerId, userId) {
  if (!ownerId || !userId) return false;
  if (String(ownerId) === String(userId)) return false;
  const isId = (v) => /^[a-f\d]{24}$/i.test(String(v));
  if (!isId(ownerId) || !isId(userId)) return false;
  const found = await TeamMember.exists({ owner: ownerId, member: userId, status: 'active' });
  return Boolean(found);
}

/** Owner, administrator, or active staff member of the listing's seller. */
async function canManage(vehicle, req) {
  if (String(vehicle.seller) === String(req.userId)) return true;
  if (req.user && req.user.role === 'admin') return true;
  return isActiveMember(vehicle.seller, req.userId);
}

/**
 * Which dealer the request acts for. No `dealer` value (or your own id)
 * means yourself; anything else must be a dealer you are active staff of.
 * @returns {Promise<string>} the owner's user id
 */
async function resolveDealer(req, requested) {
  if (!requested || String(requested) === String(req.userId)) return String(req.userId);
  if (!/^[a-f\d]{24}$/i.test(String(requested))) throw ApiError.badRequest('Invalid dealer');
  if (!(await isActiveMember(requested, req.userId))) throw ApiError.forbidden('You are not on that dealer\'s team');
  return String(requested);
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

module.exports = { MAX_MEMBERS, INVITE_DAYS, isActiveMember, canManage, resolveDealer, normalizeEmail };

// =============================================================
// END OF FILE: backend/src/services/teamService.js
// PROJECT: Rotavo Motors
// =============================================================
