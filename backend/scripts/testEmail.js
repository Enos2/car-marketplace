// =============================================================
// FILE: backend/scripts/testEmail.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run test:email -- you@example.com` sends ONE clearly labelled test
//   message through the same email code the site uses, so you learn before
//   launch whether sign-up emails, password resets and the server-error alert
//   (ALERT_EMAIL) will really arrive.
//
//   Usage (from the backend folder):
//     npm run test:email -- you@example.com
//     npm run test:email                      (sends to ALERT_EMAIL)
//
//   What it does:
//     1. prints which email settings are in use (never the user name or
//        password, only whether they are set);
//     2. asks the mail server to confirm the sign-in (nodemailer verify), which
//        gives a precise error with a plain-words fix when something is wrong;
//     3. sends the test message and prints the result.
//   Without SMTP settings in development the message is only printed in this
//   window (nothing is sent). In production without SMTP it reports failure.
//   Reads settings from the project-root .env; on Render use the dashboard.
// =============================================================

'use strict';

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const env = require('../src/config/env');
const email = require('../src/services/emailService');
const { describeSmtp, explainSmtpError } = require('../src/services/smtpHints');

const settings = { ...env, ALERT_EMAIL: (process.env.ALERT_EMAIL || '').trim() };

async function main() {
  const given = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const to = (given || settings.ALERT_EMAIL || '').trim();
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    throw new Error('Give an address: npm run test:email -- you@example.com (or set ALERT_EMAIL in the project-root .env)');
  }

  console.log('Email settings in use:');
  for (const line of describeSmtp(settings)) console.log(`  ${line}`);
  console.log('');

  if (!email.smtpConfigured) {
    console.log('SMTP is not fully set (SMTP_HOST, SMTP_USER and SMTP_PASS are needed), so real delivery is off.');
  } else {
    let nodemailer = null;
    try { nodemailer = require('nodemailer'); } catch { /* handled below */ }
    if (!nodemailer) throw new Error('The "nodemailer" package is not installed. Run: npm install nodemailer');
    process.stdout.write('Checking the sign-in with the mail server... ');
    try {
      const transport = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000,
      });
      await transport.verify();
      console.log('OK');
    } catch (err) {
      console.log('FAILED');
      console.log(`  ${err.code || 'error'}: ${err.message}`);
      console.log(`  Likely fix: ${explainSmtpError(err, settings)}`);
      process.exit(1);
    }
  }

  console.log(`Sending a test message to ${to}...`);
  const result = await email.buttonEmail({
    to,
    subject: `${env.APP_NAME} email test`,
    heading: 'Email test',
    paragraphs: [
      `This is a test message from ${env.APP_NAME}. If you can read it, sign-up, password-reset and alert emails can reach you.`,
      `Sent at ${new Date().toISOString()}. Nothing needs to be done.`,
    ],
    footnote: 'You can delete this message.',
  });

  if (result.ok && result.transport === 'smtp') {
    console.log('RESULT: sent. Check the inbox, and the spam folder if you do not see it within a minute or two.');
    console.log('If it lands in spam, mark it "not spam" and make sure EMAIL_FROM uses an address you have verified with your email provider.');
  } else if (result.ok) {
    console.log('RESULT: printed above only. Nothing was sent because SMTP is not set (development mode).');
    process.exit(2);
  } else {
    console.log(`RESULT: NOT sent (${result.error || 'unknown reason'}).`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`Email test failed: ${err.message}`);
  process.exit(1);
});

// =============================================================
// END OF FILE: backend/scripts/testEmail.js
// PROJECT: Rotavo Motors
// =============================================================