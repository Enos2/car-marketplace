// =============================================================
// FILE: backend/src/services/adminDigest.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The daily administrator security email, so a problem reaches the owner
//   without anyone opening /admin/security.
//
//   buildAdminDigest()  turns the warnings of the security overview
//                       (services/securityOverview.js) into one plain-text
//                       email. Returns null when there is no "warn" level
//                       warning, so a quiet day sends nothing. Info level
//                       warnings are only counted ("and 2 lower-priority
//                       notes"), the page has the detail.
//   sendAdminDigest()   gathers the overview, builds the email and sends it.
//                       The gatherer and the sender are passed in, so it is
//                       tested without a database or a mail server.
//
//   What the email never holds: the names of administrators (the warning
//   about administrators without two-factor is reduced to a count here),
//   addresses, amounts, message text or any person's details. Warning
//   messages are numbers only already. It goes to ALERT_EMAIL, the same
//   address as the server-error alerts. Without ALERT_EMAIL nothing is sent.
// =============================================================

'use strict';

const MAX_LINES = 12;

/** The message to show in the email (no names). */
function safeMessage(w, adminsWithoutMfa) {
  if (w.code === 'admins_without_mfa') {
    const n = Array.isArray(adminsWithoutMfa) ? adminsWithoutMfa.length : 0;
    return `${n} administrator${n === 1 ? ' has' : 's have'} no two-factor authentication. Open the security page to see who.`;
  }
  return String(w.message || '');
}

/**
 * @param {{ warnings: {level:string, code:string, message:string}[], adminsWithoutMfa?: any[], base?: string, siteName?: string }} p
 * @returns {null | { subject: string, text: string, count: number }}
 */
function buildAdminDigest({ warnings, adminsWithoutMfa, base = '', siteName = 'Rotavo Motors' }) {
  const list = Array.isArray(warnings) ? warnings : [];
  const warn = list.filter((w) => w && w.level === 'warn');
  if (warn.length === 0) return null;
  const info = list.filter((w) => w && w.level !== 'warn').length;
  const shown = warn.slice(0, MAX_LINES);
  const lines = [
    `${siteName}: ${warn.length} security warning${warn.length === 1 ? '' : 's'} need${warn.length === 1 ? 's' : ''} a look.`,
    '',
    ...shown.map((w) => `- ${safeMessage(w, adminsWithoutMfa)}`),
  ];
  if (warn.length > shown.length) lines.push(`- And ${warn.length - shown.length} more on the security page.`);
  if (info > 0) lines.push('', `There ${info === 1 ? 'is' : 'are'} also ${info} lower-priority note${info === 1 ? '' : 's'} on the security page.`);
  lines.push('', base ? `Security page: ${String(base).replace(/\/+$/, '')}/admin/security` : 'Open the security page in the admin area.');
  lines.push('', 'You get this email once a day, and only when there is a warning.');
  return {
    subject: `[${siteName}] ${warn.length} security warning${warn.length === 1 ? '' : 's'}`,
    text: lines.join('\n'),
    count: warn.length,
  };
}

/**
 * @param {{ gather: (now: Date) => Promise<object>, send: (m: {to:string, subject:string, text:string}) => Promise<{ok:boolean}>, to: string, base?: string, now?: Date }} p
 * @returns {Promise<{ sent: boolean, reason?: string, warnings?: number }>}
 */
async function sendAdminDigest({ gather, send, to, base, now = new Date() }) {
  if (!to) return { sent: false, reason: 'no-recipient' };
  const overview = await gather(now);
  const mail = buildAdminDigest({ warnings: overview.warnings, adminsWithoutMfa: overview.adminsWithoutMfa, base });
  if (!mail) return { sent: false, reason: 'no-warnings' };
  const res = await send({ to, subject: mail.subject, text: mail.text });
  if (!res || !res.ok) return { sent: false, reason: 'send-failed', warnings: mail.count };
  return { sent: true, warnings: mail.count };
}

module.exports = { buildAdminDigest, sendAdminDigest };

// =============================================================
// END OF FILE: backend/src/services/adminDigest.js
// PROJECT: Rotavo Motors
// =============================================================