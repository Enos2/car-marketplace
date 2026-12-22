// =============================================================
// FILE: backend/tests/emailLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The weekly buyer digest, the weekly seller digest and the email copies
//   of in-app notifications are written in the language saved on the
//   account:
//     - English and Kiswahili have the same messages, and each message
//       gives text with no "undefined" in it;
//     - a Kiswahili account gets Kiswahili, anything else gets the old
//       English text;
//     - the senders really pass each person's language along;
//     - private text (messages, enquiries, offers) is still never copied
//       into a notification email, in either language.
//   Run: cd backend && npm test
// =============================================================

'use strict';

require('./helpers/testEnv');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { emailMessagesFor, MESSAGES } = require('../src/services/emailMessages');
const { buildBuyerDigest, sendBuyerDigests } = require('../src/services/buyerDigest');
const { buildDigest, sendWeeklyDigests } = require('../src/services/sellerDigest');
const notifEmail = require('../src/services/notificationEmailService');

const BASE = 'https://rotavo.test';
const drops = [{ _id: 'd1', year: 2018, make: 'Toyota', model: 'Harrier', priceAmount: 4200000, priceCurrency: 'KES', priceDropPercent: 6 }];
const sold = [{ _id: 's1', year: 2019, make: 'Subaru', model: 'Forester' }];
const summary = {
  week: { enquiries: 3, offers: 1, sold: 2 },
  attention: [{ text: 'An offer is waiting' }],
  promotions: { running: 2, soonestEndsInDays: 1 },
  spend: { last30DaysKes: 4500 },
};

function shapeOf(o) {
  return Object.keys(o).sort().map((k) => (o[k] && typeof o[k] === 'object' ? `${k}{${shapeOf(o[k])}}` : `${k}:${typeof o[k]}`)).join(',');
}

test('English and Kiswahili have exactly the same messages', () => {
  assert.equal(shapeOf(MESSAGES.sw), shapeOf(MESSAGES.en));
});

test('unknown languages fall back to English', () => {
  for (const bad of [undefined, null, 'fr', 'SW', {}, 5]) assert.equal(emailMessagesFor(bad), MESSAGES.en);
  assert.equal(emailMessagesFor('sw'), MESSAGES.sw);
});

test('buyer digest: English is unchanged, Kiswahili is Kiswahili', () => {
  const en = buildBuyerDigest({ drops, sold, name: 'Amina Wanjiru', base: BASE });
  const sw = buildBuyerDigest({ drops, sold, name: 'Amina Wanjiru', base: BASE, language: 'sw' });
  assert.match(en.subject, /Price drop on a car you saved/);
  assert.match(en.paragraphs[0], /^Hi Amina, here is what changed/);
  assert.match(sw.subject, /Bei imeshuka kwa gari ulilohifadhi/);
  assert.match(sw.paragraphs[0], /^Habari Amina, /);
  assert.match(sw.paragraphs.join('\n'), /Toyota Harrier: sasa .* \(imeshuka 6%\)\. https:\/\/rotavo\.test\/vehicles\/d1/);
  assert.match(sw.paragraphs.join('\n'), /Yaliyouzwa wiki hii:\n- 2019 Subaru Forester/);
  assert.equal(sw.ctaUrl, `${BASE}/favorites`);
  assert.match(sw.footnote, /mipangilio yako ya arifa: https:\/\/rotavo\.test\/notifications\/preferences/);
  assert.doesNotMatch(JSON.stringify(sw), /undefined|NaN/);
});

test('buyer digest: Kiswahili long lists and one-click stop link', () => {
  const many = Array.from({ length: 11 }, (_, i) => ({ _id: `v${i}`, year: 2020, make: 'A', model: 'B', priceAmount: 100, priceCurrency: 'KES', priceDropPercent: 3 }));
  const sw = buildBuyerDigest({ drops: many, sold: [], base: BASE, language: 'sw', unsubscribeUrl: `${BASE}/unsubscribe?t=abc` });
  assert.match(sw.paragraphs.join('\n'), /…na mengine 3\./);
  assert.match(sw.subject, /magari 11 uliyohifadhi/);
  assert.match(sw.footnote, /kubofya mara moja: https:\/\/rotavo\.test\/unsubscribe\?t=abc/);
  assert.equal(sw.unsubscribeUrl, `${BASE}/unsubscribe?t=abc`);
});

test('seller digest: English is unchanged, Kiswahili is Kiswahili', () => {
  const en = buildDigest({ summary, name: 'Juma Otieno', base: BASE });
  const sw = buildDigest({ summary, name: 'Juma Otieno', base: BASE, language: 'sw' });
  assert.match(en.paragraphs[1], /^Last 7 days: 3 enquiries, 1 offer, 2 sold\.$/);
  assert.match(sw.paragraphs[0], /^Habari Juma, /);
  assert.equal(sw.paragraphs[1], 'Siku 7 zilizopita: maswali 3, ofa 1, yaliyouzwa 2.');
  assert.match(sw.paragraphs.join('\n'), /Matangazo yanayoendelea: 2 \(linalofuata linaisha baada ya siku 1\)\./);
  assert.match(sw.paragraphs.join('\n'), /KES 4,500\./);
  assert.match(sw.subject, /mambo 1 yanakusubiri/);
  assert.equal(sw.ctaUrl, `${BASE}/seller`);
  assert.doesNotMatch(JSON.stringify(sw), /undefined|NaN/);
});

test('seller digest: a quiet week still sends nothing in either language', () => {
  const quiet = { week: { enquiries: 0, offers: 0, sold: 0 }, attention: [], promotions: {}, spend: {} };
  assert.equal(buildDigest({ summary: quiet, base: BASE, language: 'sw' }), null);
});

test('notification emails: frame in the account language, private text never copied', () => {
  for (const language of ['en', 'sw']) {
    for (const type of ['message.new', 'enquiry.new', 'offer.new', 'offer.update']) {
      const m = notifEmail.buildEmail({ type, title: 'T', body: 'My phone is 0712 345 678', link: '/x', base: BASE, language });
      assert.ok(!JSON.stringify(m).includes('0712'), `${language} ${type}`);
    }
  }
  const en = notifEmail.buildEmail({ type: 'message.new', title: 'New message', link: '/messages', base: BASE });
  const sw = notifEmail.buildEmail({ type: 'message.new', title: 'New message', link: '/messages', base: BASE, language: 'sw' });
  assert.equal(en.paragraphs[0], 'Open Rotavo Motors to read it.');
  assert.equal(en.ctaLabel, 'Open Rotavo Motors');
  assert.equal(sw.paragraphs[0], 'Fungua Rotavo Motors ili uisome.');
  assert.match(sw.footnote, /mipangilio yako ya arifa: https:\/\/rotavo\.test\/notifications\/preferences/);
  assert.equal(sw.ctaUrl, `${BASE}/messages`);
  const alert = notifEmail.buildEmail({ type: 'alert.priceDrop', title: 'Price drop', body: 'Now KES 5', link: '/v/1', base: BASE, language: 'sw' });
  assert.deepEqual(alert.paragraphs, ['Now KES 5'], 'the notification text itself is left as written');
  assert.equal(notifEmail.buildEmail({ type: 'alert.priceDrop', title: 'T', base: BASE, language: 'sw' }).paragraphs[0], 'Fungua Rotavo Motors kuona maelezo.');
});

test('deliver: the account language reaches the email', async () => {
  const sent = [];
  const owner = { email: 'a@b.co', emailVerifiedAt: new Date(), notificationPrefs: { emailAlerts: true }, language: 'sw' };
  const result = await notifEmail.deliver({
    owner,
    notification: { _id: 'n1', user: 'u1', type: 'message.new', title: 'New message', body: 'secret', link: '/messages' },
    base: BASE,
    countRecent: async () => 0,
    markEmailed: async () => {},
    send: async (p) => { sent.push(p); return { ok: true }; },
  });
  assert.equal(result, 'sent');
  assert.equal(sent[0].paragraphs[0], 'Fungua Rotavo Motors ili uisome.');
});

const chain = (rows) => ({ select() { return this; }, limit() { return this; }, lean: async () => rows, then: (a, b) => Promise.resolve(rows).then(a, b) });

test('buyer digests are sent in each buyer\'s own language', async () => {
  const sent = [];
  const buyers = [
    { _id: 'b1', email: 'sw@x.co', name: 'Amina', language: 'sw' },
    { _id: 'b2', email: 'en@x.co', name: 'Brian', language: 'en' },
    { _id: 'b3', email: 'old@x.co', name: 'Cate' }, // account made before the language setting existed
  ];
  const out = await sendBuyerDigests({
    User: { find: () => chain(buyers) },
    Favorite: { find: () => chain([{ vehicle: 'd1' }]) },
    Vehicle: { find: () => chain([{ _id: 'd1', status: 'sold', soldAt: new Date(Date.now() - 3600000), year: 2019, make: 'Subaru', model: 'Forester' }]) },
    BuyerDigestLog: { create: async () => ({}), updateOne: async () => ({}) },
    buttonEmail: async (p) => { sent.push(p); return { ok: true }; },
    base: BASE,
  });
  assert.equal(out.sent, 3);
  assert.equal(sent.find((m) => m.to === 'sw@x.co').subject, 'Gari ulilohifadhi limeuzwa');
  assert.equal(sent.find((m) => m.to === 'en@x.co').subject, 'A car you saved has been sold');
  assert.equal(sent.find((m) => m.to === 'old@x.co').subject, 'A car you saved has been sold');
});

test('the senders ask the database for the language field', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
  assert.match(read('services/buyerDigest.js'), /\.select\('email name language'\)/);
  assert.match(read('services/sellerDigest.js'), /\.select\('email name language'\)/);
  assert.match(read('services/notificationService.js'), /\.select\('notificationPrefs email emailVerifiedAt language'\)/);
  assert.match(read('services/sellerDigest.js'), /language: languageOf\(s\)/);
  assert.match(read('services/buyerDigest.js'), /language: languageOf\(b\)/);
  assert.match(read('services/notificationEmailService.js'), /language: languageOf\(owner\)/);
});

// =============================================================
// END OF FILE: backend/tests/emailLanguage.test.js
// PROJECT: Rotavo Motors
// =============================================================