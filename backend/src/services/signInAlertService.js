// =============================================================
// FILE: backend/src/services/signInAlertService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells people when their account is signed in from a browser and
//   operating system it has not been used from before, so a stolen
//   password is noticed in minutes instead of weeks.
//
//   Rules (pure, tested):
//     - A "device" is the browser plus the operating system read from the
//       User-Agent (for example "Chrome on Windows"). The IP address is
//       NOT part of it: phones change IP all day and would cause alert
//       fatigue; it is only shown in the message.
//     - Compared with the sign-ins of the last 90 days (up to 200 records).
//     - The very first sign-in of an account never alerts (nothing to
//       compare with), so a new user is not alarmed.
//     - If the history cannot be read, no alert is sent (never block a
//       sign-in because of this).
//   The alert goes by email and as an in-app notification, in the
//   background, and never fails or slows the sign-in.
//
//   Also here: the alert for a replayed (possibly stolen) session token,
//   sent once per session when sessionService ends that session.
//
//   The words come from securityMessages.js in the language saved on the
//   account (English when none is saved).
//
//   The history model and the sender are passed in so the logic can be
//   tested without a database.
// =============================================================

'use strict';

const { messagesFor } = require('./securityMessages');
const { languageOf } = require('./languagePrefs');

const HISTORY_DAYS = 90;
const HISTORY_LIMIT = 200;

/** Browser and operating system from a User-Agent string. */
function parseDevice(userAgent = '') {
  const ua = String(userAgent);
  let browser = 'Browser';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  let os = 'unknown device';
  if (/Windows/.test(ua)) os = 'Windows';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';
  return { browser, os };
}

function deviceLabel(userAgent) {
  const { browser, os } = parseDevice(userAgent);
  return `${browser} on ${os}`;
}

/**
 * Is this sign-in from a device the account has not used before?
 * @param {{ userAgent?: string }[]} history earlier sessions of this user
 * @param {string} userAgent the current sign-in's User-Agent
 */
function isNewDevice(history, userAgent) {
  if (!Array.isArray(history) || history.length === 0) return false;
  const now = deviceLabel(userAgent);
  return !history.some((h) => deviceLabel(h && h.userAgent) === now);
}

/** Shorten an address for the message (never reveals more than the first parts). */
function maskIp(ip) {
  const v = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) return `${v.split('.').slice(0, 2).join('.')}.x.x`;
  if (v.includes(':')) return `${v.split(':').slice(0, 2).join(':')}::`;
  return 'unknown';
}

/**
 * Look at the account's recent sessions and decide if this sign-in is from a new device.
 * @returns {Promise<boolean>} false when unsure
 */
async function detectNewDevice({ RefreshToken, userId, userAgent, now = new Date() }) {
  try {
    const since = new Date(now.getTime() - HISTORY_DAYS * 86400000);
    const rows = await RefreshToken.find({ user: userId, createdAt: { $gte: since } })
      .select('userAgent')
      .limit(HISTORY_LIMIT)
      .lean();
    return isNewDevice(rows, userAgent);
  } catch {
    return false;
  }
}

/** The words of the alert, in the given language ('en' or 'sw'). */
function buildAlert({ userAgent, ip, now = new Date(), language = 'en' }) {
  const m = messagesFor(language).newDevice;
  const when = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return {
    heading: m.heading,
    detail: m.detail({ device: deviceLabel(userAgent), address: maskIp(ip), when }),
    advice: m.advice,
  };
}

/**
 * Send the alert (email and in-app). Never throws.
 * @param {{ user: object, userAgent: string, ip: string, sendEmail: Function, notify: Function, appName: string }} p
 */
function sendAlert({ user, userAgent, ip, sendEmail, notify, appName }) {
  try {
    const language = languageOf(user);
    const { heading, detail, advice } = buildAlert({ userAgent, ip, language });
    Promise.resolve(
      sendEmail({
        to: user.email,
        subject: messagesFor(language).subject(appName),
        heading,
        paragraphs: [detail, advice],
      })
    ).catch(() => {});
    Promise.resolve(notify(user._id, { type: 'security.alert', title: heading, body: detail, link: '/account/security' })).catch(() => {});
  } catch {
    /* an alert must never break a sign-in */
  }
}

/** The words of the "old sign-in token was reused" alert. No token or id is ever included. */
function buildReuseAlert({ userAgent, ip, now = new Date(), language = 'en' }) {
  const m = messagesFor(language).reuse;
  const when = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return {
    heading: m.heading,
    detail: m.detail({ device: deviceLabel(userAgent), address: maskIp(ip), when }),
    advice: m.advice,
  };
}

/**
 * Tell the owner a replayed session token was detected and that session ended. Never throws.
 * @param {{ user: object, userAgent: string, ip: string, sendEmail: Function, notify: Function, appName: string }} p
 */
function sendReuseAlert({ user, userAgent, ip, sendEmail, notify, appName }) {
  try {
    const language = languageOf(user);
    const { heading, detail, advice } = buildReuseAlert({ userAgent, ip, language });
    Promise.resolve(
      sendEmail({
        to: user.email,
        subject: messagesFor(language).subject(appName),
        heading,
        paragraphs: [detail, advice],
      })
    ).catch(() => {});
    Promise.resolve(notify(user._id, { type: 'security.alert', title: heading, body: detail, link: '/account/security' })).catch(() => {});
  } catch {
    /* an alert must never break a request */
  }
}

module.exports = { parseDevice, deviceLabel, isNewDevice, maskIp, detectNewDevice, buildAlert, sendAlert, buildReuseAlert, sendReuseAlert, HISTORY_DAYS };

// =============================================================
// END OF FILE: backend/src/services/signInAlertService.js
// PROJECT: Rotavo Motors
// =============================================================