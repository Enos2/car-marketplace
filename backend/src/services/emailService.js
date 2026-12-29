// =============================================================
// FILE: backend/src/services/emailService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Transactional email for Rotavo Motors.
//
//   - Development without SMTP: the email is printed to the
//     console so flows can be tested without credentials. This is
//     never done on a hosting service (env.isHosted), even if
//     NODE_ENV was forgotten.
//   - Production without SMTP: nothing is printed (messages can
//     contain secret links) and send() reports failure so callers
//     can degrade gracefully.
//   - With SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS set,
//     real delivery uses nodemailer. Install it once with:
//         npm install nodemailer
//     It is loaded lazily, so the app still starts without it.
//
//   Each real delivery attempt is counted (sent or failed, never the address or
//   text) in services/emailHealth.js, so the admin page can warn when emails fail.
//
//   buttonEmail() builds a consistent text + HTML message with a
//   single call-to-action button. All dynamic text is escaped.
// =============================================================

'use strict';

const env = require('../config/env');
const logger = require('../utils/logger');
const emailHealth = require('./emailHealth');

const smtpConfigured = !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

let transporter = null;
let nodemailerMissingLogged = false;

function getTransport() {
  if (!smtpConfigured) return null;
  if (transporter) return transporter;

  let nodemailer;
  try {
    // eslint-disable-next-line global-require
    nodemailer = require('nodemailer');
  } catch {
    if (!nodemailerMissingLogged) {
      nodemailerMissingLogged = true;
      logger.error('SMTP is configured but the "nodemailer" package is not installed. Run: npm install nodemailer');
    }
    return null;
  }

  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  return transporter;
}

/**
 * Headers that make Gmail, Apple Mail and others show their own "Unsubscribe"
 * link next to the sender. Only a plain https address (or http on localhost) is
 * accepted, and anything that could break out of the header (angle brackets,
 * spaces, line breaks) is refused, so a bad value can never inject a header.
 * @returns {object|undefined}
 */
function listUnsubscribeHeaders(url) {
  const value = String(url || '');
  if (value.length > 500 || /[<>\s]/.test(value)) return undefined;
  if (!/^https:\/\/[^/]+\//.test(value) && !/^http:\/\/localhost(:\d+)?\//.test(value)) return undefined;
  return { 'List-Unsubscribe': `<${value}>` };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Send a transactional email.
 * @param {{to: string, subject: string, text: string, html?: string, headers?: object}} params
 * @returns {Promise<{ok: boolean, transport: string, error?: string}>}
 */
async function send({ to, subject, text, html, headers }) {
  if (!to) {
    return { ok: false, transport: 'none', error: 'Missing recipient' };
  }

  if (!smtpConfigured) {
    // Never print a message (it can hold a reset link) on a hosting service, even if NODE_ENV was forgotten.
    if (env.isDev && !env.isHosted) {
      logger.info('Email (dev mode, not sent)', { to, subject });
      console.log('\n----- EMAIL (dev) -----');
      console.log(`To:      ${to}`);
      console.log(`Subject: ${subject}`);
      console.log('---');
      console.log(text);
      console.log('----- END EMAIL -----\n');
      return { ok: true, transport: 'console' };
    }
    logger.warn('Email not sent: SMTP is not configured', { subject });
    return { ok: false, transport: 'none', error: 'Email delivery is not configured' };
  }

  const transport = getTransport();
  if (!transport) {
    emailHealth.record(false); // SMTP is set up but the mail package is missing: a real delivery failure
    return { ok: false, transport: 'smtp', error: 'Email transport unavailable' };
  }

  try {
    await transport.sendMail({ from: env.EMAIL_FROM, to, subject, text, html, ...(headers ? { headers } : {}) });
    emailHealth.record(true);
    return { ok: true, transport: 'smtp' };
  } catch (err) {
    emailHealth.record(false);
    logger.warn('Email delivery failed', { subject, reason: err.message });
    return { ok: false, transport: 'smtp', error: 'Email delivery failed' };
  }
}

/**
 * Build and send a message with one call-to-action button.
 * @param {{ to: string, subject: string, heading: string, paragraphs: string[], ctaLabel?: string, ctaUrl?: string, footnote?: string, unsubscribeUrl?: string }} params
 *   unsubscribeUrl (optional): adds a List-Unsubscribe header so mail apps show their own "Unsubscribe" link.
 */
async function buttonEmail({ to, subject, heading, paragraphs, ctaLabel, ctaUrl, footnote, unsubscribeUrl }) {
  const textParts = [heading, '', ...paragraphs];
  if (ctaUrl) textParts.push('', `${ctaLabel || 'Open'}: ${ctaUrl}`);
  if (footnote) textParts.push('', footnote);
  textParts.push('', `- ${env.APP_NAME}`);

  const htmlParas = paragraphs
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#2b3038">${escapeHtml(p)}</p>`)
    .join('');
  const button = ctaUrl
    ? `<p style="margin:24px 0"><a href="${escapeHtml(ctaUrl)}" style="background:#e24a35;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;display:inline-block">${escapeHtml(ctaLabel || 'Open')}</a></p>`
    : '';
  const foot = footnote
    ? `<p style="margin:24px 0 0;font-size:12px;color:#68717d">${escapeHtml(footnote)}</p>`
    : '';

  const html =
    `<div style="background:#f6f5f2;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">` +
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">` +
    `<p style="margin:0 0 24px;font-size:13px;letter-spacing:0.18em;font-weight:700;color:#15191f">${escapeHtml(env.APP_NAME.toUpperCase())}</p>` +
    `<h1 style="margin:0 0 16px;font-size:22px;color:#15191f">${escapeHtml(heading)}</h1>` +
    `${htmlParas}${button}${foot}</div></div>`;

  return send({ to, subject, text: textParts.join('\n'), html, headers: listUnsubscribeHeaders(unsubscribeUrl) });
}

module.exports = { send, buttonEmail, smtpConfigured, listUnsubscribeHeaders };

// =============================================================
// END OF FILE: backend/src/services/emailService.js
// PROJECT: Rotavo Motors
// =============================================================