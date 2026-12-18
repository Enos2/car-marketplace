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
//   The history model and the sender are passed in so the logic can be
//   tested without a database.
// =============================================================

'use strict';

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

/** The words of the alert. */
function buildAlert({ userAgent, ip, now = new Date() }) {
  const device = deviceLabel(userAgent);
  const when = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return {
    heading: 'New sign-in to your account',
    detail: `Your account was signed in from ${device} (address ${maskIp(ip)}) at ${when}, a device we have not seen for you before.`,
  };
}

/**
 * Send the alert (email and in-app). Never throws.
 * @param {{ user: object, userAgent: string, ip: string, sendEmail: Function, notify: Function, appName: string }} p
 */
function sendAlert({ user, userAgent, ip, sendEmail, notify, appName }) {
  try {
    const { heading, detail } = buildAlert({ userAgent, ip });
    Promise.resolve(
      sendEmail({
        to: user.email,
        subject: `${appName} security alert`,
        heading,
        paragraphs: [
          detail,
          'If this was you, no action is needed. If it was not, reset your password immediately, then use "Sign out everywhere" in your account security settings.',
        ],
      })
    ).catch(() => {});
    Promise.resolve(notify(user._id, { type: 'security.alert', title: heading, body: detail, link: '/account/security' })).catch(() => {});
  } catch {
    /* an alert must never break a sign-in */
  }
}

/** The words of the "old sign-in token was reused" alert. No token or id is ever included. */
function buildReuseAlert({ userAgent, ip, now = new Date() }) {
  const device = deviceLabel(userAgent);
  const when = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return {
    heading: 'A sign-in on your account was ended for safety',
    detail: `An old sign-in token for your account was used again from ${device} (address ${maskIp(ip)}) at ${when}. That can mean a copy of it was stolen, so that device was signed out.`,
  };
}

/**
 * Tell the owner a replayed session token was detected and that session ended. Never throws.
 * @param {{ user: object, userAgent: string, ip: string, sendEmail: Function, notify: Function, appName: string }} p
 */
function sendReuseAlert({ user, userAgent, ip, sendEmail, notify, appName }) {
  try {
    const { heading, detail } = buildReuseAlert({ userAgent, ip });
    Promise.resolve(
      sendEmail({
        to: user.email,
        subject: `${appName} security alert`,
        heading,
        paragraphs: [
          detail,
          'If you did not expect this, change your password now, then use "Sign out everywhere" in your account security settings.',
        ],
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