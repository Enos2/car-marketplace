// =============================================================
// FILE: backend/src/services/notificationEmailService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Optional EMAIL copies of in-app notifications. Off by default: a
//   person must switch on "email me important alerts" in their
//   notification settings, and their email address must be verified.
//
//   Rules (all enforced here, so they are easy to test):
//     - Only these types can be emailed: saved-search matches, price
//       drops, outbid alerts, new enquiries, new messages, price offers
//       and offer updates, and viewing bookings, cancellations or reminders. Security and account notices are
//       not emailed by this service (the auth code sends its own).
//     - Muted types are never emailed.
//     - Enquiry, message and offer emails never contain the text itself, only
//       "open Rotavo Motors to read it", so private conversations do
//       not sit in mailboxes.
//     - At most HOURLY_CAP alert emails per person per hour; the rest
//       stay in-app only.
//     - Links always point at the site's own address (first CLIENT_URL
//       origin) and use in-app paths only.
//     - Every email says why it was sent and links to the settings. The frame
//       (button, footnote, "open to read it") is in the account's language; the
//       title and text of the notification itself stay as they were written.
//   Delivery is best-effort and never blocks or breaks the action that
//   created the notification.
//
//   buildEmail, wantsEmail and baseUrl are pure. deliver() takes its
//   helpers as arguments so it can be tested without a database.
// =============================================================

'use strict';

const { isMuted } = require('./notificationPrefsService');
const { emailMessagesFor } = require('./emailMessages');
const { languageOf } = require('./languagePrefs');

const EMAILABLE_TYPES = [
  'alert.savedSearch',
  'alert.priceDrop',
  'auction.outbid',
  'enquiry.new',
  'message.new',
  'viewing.booked',
  'viewing.cancelled',
  'viewing.reminder',
  'offer.new',
  'offer.update',
];

/** Types whose text is private: the email never repeats it. */
const PRIVATE_TEXT_TYPES = new Set(['enquiry.new', 'message.new', 'offer.new', 'offer.update']);

const HOURLY_CAP = 8;

/** @returns {string} the first allowed site origin, without a trailing slash */
function baseUrl(origins) {
  const list = Array.isArray(origins) ? origins.filter((o) => typeof o === 'string' && o) : [];
  const https = list.find((o) => o.startsWith('https://'));
  return String(https || list[0] || '').replace(/\/+$/, '');
}

/**
 * @param {{ email?: string, emailVerifiedAt?: Date|null, notificationPrefs?: { muted?: string[], emailAlerts?: boolean } }} owner
 * @param {string} type
 * @returns {boolean}
 */
function wantsEmail(owner, type) {
  if (!owner || !owner.email || !owner.emailVerifiedAt) return false;
  const prefs = owner.notificationPrefs || {};
  if (prefs.emailAlerts !== true) return false;
  if (!EMAILABLE_TYPES.includes(type)) return false;
  return !isMuted(prefs, type);
}

function safeLink(link) {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') && !link.includes('\\') ? link : '/notifications';
}

/**
 * @param {{ type: string, title: string, body?: string, link?: string, base: string, language?: string }} n
 * @returns {{ subject: string, heading: string, paragraphs: string[], ctaLabel: string, ctaUrl: string, footnote: string }}
 */
function buildEmail({ type, title, body = '', link = '', base, language }) {
  const m = emailMessagesFor(language).notification;
  const isPrivate = PRIVATE_TEXT_TYPES.has(type);
  const text = !isPrivate && body ? String(body).slice(0, 300) : '';
  const paragraphs = [text || (isPrivate ? m.privateText : m.genericText)];
  return {
    subject: String(title).slice(0, 120),
    heading: String(title).slice(0, 120),
    paragraphs,
    ctaLabel: m.cta,
    ctaUrl: `${base}${safeLink(link)}`,
    footnote: m.footnote(base),
  };
}

/**
 * Send the email copy of a notification when the owner wants it.
 * @param {object} args
 * @param {object} args.owner         user document (email, emailVerifiedAt, notificationPrefs)
 * @param {object} args.notification  the saved notification ({ _id, user, type, title, body, link })
 * @param {string} args.base          site address
 * @param {(userId: any) => Promise<number>} args.countRecent  alert emails sent to this user in the last hour
 * @param {(n: object) => Promise<void>} args.markEmailed      remember that this one was emailed
 * @param {(params: object) => Promise<{ok: boolean}>} args.send  buttonEmail-style sender
 * @returns {Promise<'sent'|'skipped'|'throttled'|'failed'>}
 */
async function deliver({ owner, notification, base, countRecent, markEmailed, send }) {
  if (!base || !notification || !wantsEmail(owner, notification.type)) return 'skipped';
  const recent = await countRecent(notification.user);
  if (recent >= HOURLY_CAP) return 'throttled';
  // Read the fields one by one: a Mongoose document does not spread into plain properties.
  const mail = buildEmail({ type: notification.type, title: notification.title, body: notification.body, link: notification.link, base, language: languageOf(owner) });
  const result = await send({ to: owner.email, ...mail });
  if (!result || !result.ok) return 'failed';
  await markEmailed(notification);
  return 'sent';
}

module.exports = { EMAILABLE_TYPES, PRIVATE_TEXT_TYPES, HOURLY_CAP, baseUrl, wantsEmail, buildEmail, deliver };

// =============================================================
// END OF FILE: backend/src/services/notificationEmailService.js
// PROJECT: Rotavo Motors
// =============================================================