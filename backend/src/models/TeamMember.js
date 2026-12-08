// =============================================================
// FILE: backend/src/models/TeamMember.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A staff member of a dealer. The dealer owner invites a person
//   by email; the invite is a single-use token (only its hash is
//   stored). Once a signed-in seller accepts it, the member can
//   manage the dealer's listings (see services/teamService.js).
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const STATUSES = ['invited', 'active', 'removed'];

const teamMemberSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    member: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    invitedEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    status: { type: String, enum: STATUSES, default: 'invited', index: true },
    tokenHash: { type: String, default: null, select: false },
    expiresAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    removedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

teamMemberSchema.index({ owner: 1, status: 1 });
teamMemberSchema.index({ owner: 1, invitedEmail: 1 });
teamMemberSchema.index({ tokenHash: 1 }, { sparse: true });

const TeamMember = mongoose.model('TeamMember', teamMemberSchema);
TeamMember.STATUSES = STATUSES;

module.exports = TeamMember;

// =============================================================
// END OF FILE: backend/src/models/TeamMember.js
// PROJECT: Rotavo Motors
// =============================================================
