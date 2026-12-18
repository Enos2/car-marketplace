// =============================================================
// FILE: backend/src/models/AuditLog.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Immutable trail of privileged and security-relevant actions
//   (spec §10, §27). Written by services and controllers when
//   significant events occur (sign-in, admin moderation, MFA
//   changes, session revocation).
//
//   Append-only: the model refuses updates and deletes made
//   through the application. For stronger protection, also give
//   the production database user no update/delete rights on the
//   auditlogs collection (see README).
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const auditLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    action: { type: String, required: true, index: true }, // e.g. 'vehicle.approve'
    targetType: { type: String, required: true },          // 'vehicle' | 'user' | 'inquiry' | ...
    targetId: { type: Schema.Types.ObjectId, default: null, index: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '', maxlength: 300 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

auditLogSchema.index({ createdAt: -1 });
// "Recent activity" on the Security page: one person's newest events, newest first.
auditLogSchema.index({ actor: 1, createdAt: -1 });

// ----- Append-only enforcement -----------------------------------
const BLOCKED_QUERY_OPS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];

auditLogSchema.pre(BLOCKED_QUERY_OPS, { document: false, query: true }, function blockMutation() {
  throw new Error('Audit logs are append-only');
});

auditLogSchema.pre('deleteOne', { document: true, query: false }, function blockDocDelete() {
  throw new Error('Audit logs are append-only');
});

auditLogSchema.pre('save', function blockResave() {
  if (!this.isNew) {
    throw new Error('Audit logs are append-only');
  }
});

module.exports = mongoose.model('AuditLog', auditLogSchema);

// =============================================================
// END OF FILE: backend/src/models/AuditLog.js
// PROJECT: Rotavo Motors
// =============================================================