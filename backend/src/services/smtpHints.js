// =============================================================
// FILE: backend/src/services/smtpHints.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Plain-words help for `npm run test:email` (pure, tested).
//
//   describeSmtp(settings)      lines that say what email settings are in
//                               use WITHOUT revealing the user name or
//                               password (only whether they are set)
//   explainSmtpError(err, s)    turns a nodemailer error into the most likely
//                               cause and fix (wrong password, wrong port or
//                               TLS setting, blocked network, bad address...)
//   Nothing here sends anything or reads a file.
// =============================================================

'use strict';

function describeSmtp({ SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE, EMAIL_FROM, ALERT_EMAIL } = {}) {
  const lines = [];
  lines.push(`SMTP_HOST:   ${SMTP_HOST ? SMTP_HOST : '(not set)'}`);
  lines.push(`SMTP_PORT:   ${SMTP_PORT || '(not set)'}${SMTP_PORT === 465 ? '  (usually needs SMTP_SECURE=true)' : SMTP_PORT === 587 ? '  (usually SMTP_SECURE=false)' : ''}`);
  lines.push(`SMTP_SECURE: ${SMTP_SECURE ? 'true' : 'false'}`);
  lines.push(`SMTP_USER:   ${SMTP_USER ? 'set' : '(not set)'}`);
  lines.push(`SMTP_PASS:   ${SMTP_PASS ? 'set' : '(not set)'}`);
  lines.push(`EMAIL_FROM:  ${EMAIL_FROM || '(not set)'}`);
  lines.push(`ALERT_EMAIL: ${ALERT_EMAIL ? 'set' : '(not set)'}`);
  return lines;
}

function explainSmtpError(err, settings = {}) {
  let code = err && err.code ? String(err.code) : '';
  // nodemailer wraps network errors as ESOCKET / ECONNECTION; the real reason is in the message.
  if (code === 'ESOCKET' || code === 'ECONNECTION') {
    const inner = /\b(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET)\b/.exec(String((err && err.message) || ''));
    if (inner) code = inner[1] === 'EAI_AGAIN' ? 'ENOTFOUND' : inner[1];
  }
  const response = err && err.responseCode ? Number(err.responseCode) : 0;
  const text = `${(err && err.message) || ''}`.toLowerCase();
  const host = String(settings.SMTP_HOST || '').toLowerCase();

  if (code === 'EAUTH' || response === 535 || /invalid login|authentication|username and password/.test(text)) {
    const gmail = /gmail|googlemail/.test(host);
    return gmail
      ? 'The mail server refused the sign-in. Gmail needs an "app password" (Google Account > Security > 2-Step Verification > App passwords), not your normal password.'
      : 'The mail server refused the user name or password. Check SMTP_USER and SMTP_PASS (many providers need an app password or API key, not the login password).';
  }
  if (code === 'ECONNREFUSED') return 'The connection was refused. Check SMTP_HOST and SMTP_PORT (587 with SMTP_SECURE=false, or 465 with SMTP_SECURE=true).';
  if (code === 'ENOTFOUND' || code === 'EDNS') return 'The mail server name was not found. Check SMTP_HOST for typing mistakes.';
  if (code === 'ETIMEDOUT' || (code === 'ESOCKET' && /timed out|timeout/.test(text))) return 'The mail server did not answer in time. The port may be blocked by your network or host (try 587 or 465), or SMTP_HOST is wrong.';
  if (/wrong version number|ssl routines|packet length/.test(text) || (code === 'ESOCKET' && /ssl|tls/.test(text))) {
    return 'The TLS setting does not match the port. Port 465 needs SMTP_SECURE=true; port 587 needs SMTP_SECURE=false.';
  }
  if (code === 'ECONNRESET' || code === 'ESOCKET') return 'The connection broke while talking to the mail server. Check SMTP_PORT and SMTP_SECURE together (465 = true, 587 = false).';
  if (code === 'EENVELOPE' || response === 550 || response === 553 || response === 501) {
    return 'The mail server did not accept an address. Check EMAIL_FROM (many providers only allow your own verified address) and the recipient.';
  }
  if (code === 'EMESSAGE' || response === 554) return 'The mail server rejected the message (often treated as spam). Check that EMAIL_FROM belongs to your verified domain.';
  return 'The email could not be sent. The details above name the cause; if unsure, check each SMTP_ setting.';
}

module.exports = { describeSmtp, explainSmtpError };

// =============================================================
// END OF FILE: backend/src/services/smtpHints.js
// PROJECT: Rotavo Motors
// =============================================================