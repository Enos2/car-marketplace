// =============================================================
// FILE: backend/src/services/notificationService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Create in-app notifications. Always best-effort: a failure to
//   notify must never break the action that triggered it (placing
//   a bid, approving a listing, booking a viewing).
// =============================================================

'use strict';

const Notification = require('../models/Notification');
const User = require('../models/User');
const { isMuted } = require('./notificationPrefsService');
const logger = require('../utils/logger');

/**
 * @param {string|object} userId recipient
 * @param {{ type?: string, title: string, body?: string, link?: string }} payload
 * @returns {Promise<object|null>}
 */
async function notify(userId, { type = 'system', title, body = '', link = '' }) {
  try {
    if (!userId || !title) return null;
    const safeType = Notification.TYPES.includes(type) ? type : 'system';
    const owner = await User.findById(userId).select('notificationPrefs').lean();
    if (isMuted(owner && owner.notificationPrefs, safeType)) return null;
    return await Notification.create({
      user: userId,
      type: safeType,
      title: String(title).slice(0, 140),
      body: String(body).slice(0, 500),
      // Only in-app paths are allowed, so a notification can never link off-site.
      link: typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') ? link.slice(0, 300) : '',
    });
  } catch (err) {
    logger.warn('Notification failed (non-fatal)', { type, reason: err.message });
    return null;
  }
}

module.exports = { notify };

// =============================================================
// END OF FILE: backend/src/services/notificationService.js
// =============================================================
