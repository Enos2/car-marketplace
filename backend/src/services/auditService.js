// =============================================================
// FILE: backend/src/services/auditService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   One small helper for writing to the append-only audit log, so
//   controllers do not each keep their own copy.
//
//   record(req, { actor, action, targetType, targetId, metadata })
//
//   Best-effort by design: if the audit write fails it is logged
//   and swallowed, so a logging problem never breaks the action
//   the user was performing. Only the user agent and IP address of
//   the request are stored with the entry; never bodies or cookies.
// =============================================================

'use strict';

const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');

/**
 * @param {import('express').Request} req the current request
 * @param {{ actor?: *, action: string, targetType?: string, targetId?: *, metadata?: object }} entry
 * @returns {Promise<void>}
 */
async function record(req, { actor = null, action, targetType = 'user', targetId = null, metadata = {} }) {
  try {
    await AuditLog.create({
      actor,
      action,
      targetType,
      targetId,
      metadata,
      ip: (req && req.ip) || '',
      userAgent: ((req && typeof req.get === 'function' && req.get('user-agent')) || '').slice(0, 300),
    });
  } catch (err) {
    logger.error('Audit log write failed', { action, reason: err.message });
  }
}

module.exports = { record };

// =============================================================
// END OF FILE: backend/src/services/auditService.js
// =============================================================
