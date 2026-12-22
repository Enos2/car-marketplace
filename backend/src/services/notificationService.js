// =============================================================
// FILE: backend/src/services/notificationService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Create in-app notifications (and, for people who switched it on, an
//   email copy; see notificationEmailService.js). Always best-effort: a failure to
//   notify must never break the action that triggered it (placing
//   a bid, approving a listing, booking a viewing).
// =============================================================

'use strict';

const Notification = require('../models/Notification');
const User = require('../models/User');
const { isMuted } = require('./notificationPrefsService');
const env = require('../config/env');
const emailService = require('./emailService');
const notificationEmail = require('./notificationEmailService');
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
    const owner = await User.findById(userId).select('notificationPrefs email emailVerifiedAt language').lean();
    if (isMuted(owner && owner.notificationPrefs, safeType)) return null;
    const created = await Notification.create({
      user: userId,
      type: safeType,
      title: String(title).slice(0, 140),
      body: String(body).slice(0, 500),
      // Only in-app paths are allowed, so a notification can never link off-site.
      link: typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') ? link.slice(0, 300) : '',
    });
    emailCopy(owner, created);
    return created;
  } catch (err) {
    logger.warn('Notification failed (non-fatal)', { type, reason: err.message });
    return null;
  }
}

/** Fire and forget: an email problem must never affect the notification. */
function emailCopy(owner, notification) {
  notificationEmail
    .deliver({
      owner,
      notification,
      base: notificationEmail.baseUrl(env.CLIENT_ORIGINS),
      countRecent: (uid) => Notification.countDocuments({ user: uid, emailedAt: { $gte: new Date(Date.now() - 3600 * 1000) } }),
      markEmailed: (n) => Notification.updateOne({ _id: n._id }, { $set: { emailedAt: new Date() } }),
      send: emailService.buttonEmail,
    })
    .catch((err) => logger.warn('Notification email failed (non-fatal)', { reason: err.message }));
}

module.exports = { notify };

// =============================================================
// END OF FILE: backend/src/services/notificationService.js
// =============================================================