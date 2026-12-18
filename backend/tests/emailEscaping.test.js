// =============================================================
// FILE: backend/tests/emailEscaping.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Text that people typed (a name, a car title, a message) ends up inside
//   emails. The HTML part must show it as plain text and never as markup,
//   and a web address with a quote in it must not be able to break out of
//   the button's link. The mail transport is replaced by a recorder, so
//   nothing is sent and no network is used.
// =============================================================

'use strict';

require('./helpers/testEnv');
// Pretend SMTP is configured (before the email module loads) so the message
// reaches the recorder below.
process.env.SMTP_HOST = 'smtp.invalid';
process.env.SMTP_USER = 'user';
process.env.SMTP_PASS = 'pass';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const sent = [];
const realLoad = Module._load;
Module._load = function patched(request, ...rest) {
  if (request === 'nodemailer') {
    return { createTransport: () => ({ sendMail: async (m) => { sent.push(m); } }) };
  }
  return realLoad.call(this, request, ...rest);
};

const { buttonEmail } = require('../src/services/emailService');

const EVIL = '<script>alert(1)</script><img src=x onerror=alert(2)>';

test('typed text is escaped in every part of the HTML', async () => {
  sent.length = 0;
  const r = await buttonEmail({
    to: 'a@example.com',
    subject: 'Hello',
    heading: `Hi ${EVIL}`,
    paragraphs: [`Name: ${EVIL}`, 'Second "quoted" & <b>bold</b>'],
    ctaLabel: `Go ${EVIL}`,
    ctaUrl: 'https://rotavo-motors.web.app/x',
    footnote: `Note ${EVIL}`,
  });
  assert.equal(r.ok, true);
  const html = sent[0].html;
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<img/i);
  assert.doesNotMatch(html, /<b>/i);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&amp; &lt;b&gt;bold&lt;\/b&gt;/);
});

test('a quote in the button address cannot break out of the link', async () => {
  sent.length = 0;
  await buttonEmail({
    to: 'a@example.com',
    subject: 'Hello',
    heading: 'H',
    paragraphs: ['p'],
    ctaLabel: 'Open',
    ctaUrl: 'https://rotavo-motors.web.app/x" onmouseover="alert(1)',
  });
  const html = sent[0].html;
  assert.doesNotMatch(html, /onmouseover="alert/);
  assert.match(html, /&quot; onmouseover=&quot;alert\(1\)/);
});

test('the plain-text part keeps the words as typed (it is not markup)', async () => {
  sent.length = 0;
  await buttonEmail({ to: 'a@example.com', subject: 'S', heading: 'H', paragraphs: ['5 < 6 & 7 > 2'] });
  assert.match(sent[0].text, /5 < 6 & 7 > 2/);
});

test('every email built in the app goes through this escaping builder', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, '..', 'src');
  const offenders = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.js') && !p.endsWith(path.join('services', 'emailService.js'))) {
        const s = fs.readFileSync(p, 'utf8');
        // building raw HTML for the plain sender would skip the escaping
        if (/\bhtml\s*:\s*[`'"]/.test(s) && /emailService/.test(s) && /\bsend\(/.test(s)) offenders.push(path.relative(dir, p));
      }
    }
  })(dir);
  assert.deepEqual(offenders, [], 'these files build raw HTML for send(): use buttonEmail instead');
});

// =============================================================
// END OF FILE: backend/tests/emailEscaping.test.js
// PROJECT: Rotavo Motors
// =============================================================