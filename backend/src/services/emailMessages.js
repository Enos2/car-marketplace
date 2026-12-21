// =============================================================
// FILE: backend/src/services/emailMessages.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The fixed words of the NON-security emails, in English and Kiswahili,
//   in one place for a translator to review: the weekly buyer digest, the
//   weekly seller digest, and the frame around email copies of in-app
//   notifications ("open Rotavo Motors to read it", the button and the
//   "why you got this" footnote).
//
//   What is NOT translated here: texts that other parts of the site
//   already wrote in English before this service sees them (the title and
//   body of an in-app notification, and the "needs your attention" lines
//   of the seller dashboard summary). Those stay as written.
//   The English text is exactly what the site has always sent.
//
//   The Kiswahili needs review by a native speaker before it is relied on.
// =============================================================

'use strict';

const { normaliseLanguage } = require('./languagePrefs');

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const hi = (name) => (name ? `Hi ${String(name).split(' ')[0]}, ` : '');
const habari = (name) => (name ? `Habari ${String(name).split(' ')[0]}, ` : '');

const footnoteEn = (root, unsub) =>
  `You get this email because you turned on email alerts. ${unsub ? `Stop these emails with one click: ${unsub}\nOr change` : 'Turn it off any time in'} your notification settings: ${root}/notifications/preferences`;
const footnoteSw = (root, unsub) =>
  `Unapata barua pepe hii kwa sababu uliwasha arifa za barua pepe. ${unsub ? `Acha barua pepe hizi kwa kubofya mara moja: ${unsub}\nAu badilisha` : 'Unaweza kuzima wakati wowote kwenye'} mipangilio yako ya arifa: ${root}/notifications/preferences`;

const MESSAGES = {
  en: {
    buyer: {
      intro: (name) => `${hi(name)}here is what changed on the cars you saved this week.`,
      dropOne: 'Price dropped:',
      dropMany: (n) => `Price dropped on ${n} cars:`,
      dropLine: ({ car, price, percent, url }) => `- ${car}: now ${price} (down ${percent}%). ${url}`,
      soldOne: 'Sold this week:',
      soldMany: (n) => `Sold this week (${n} cars):`,
      more: (n) => `…and ${n} more.`,
      subjectDrop: (n) => `Price drop on ${n === 1 ? 'a car you saved' : `${n} cars you saved`}`,
      subjectSold: 'A car you saved has been sold',
      heading: 'Your saved cars this week',
      cta: 'See my saved cars',
      unnamedCar: 'A saved car',
      footnote: footnoteEn,
    },
    seller: {
      intro: (name) => `${hi(name)}here is your week on Rotavo Motors.`,
      counts: ({ enquiries, offers, sold }) =>
        `Last 7 days: ${plural(enquiries, 'enquiry', 'enquiries')}, ${plural(offers, 'offer', 'offers')}, ${sold} sold.`,
      attention: 'Needs your attention:',
      promotions: ({ running, endsInDays }) =>
        `Promotions running: ${running}${endsInDays !== null && endsInDays !== undefined ? ` (next ends in ${plural(endsInDays, 'day', 'days')})` : ''}.`,
      spend: (kes) => `Promotion spend in the last 30 days: KES ${Number(kes).toLocaleString('en-KE')}.`,
      subjectAttention: (n) => `Your week: ${plural(n, 'thing needs', 'things need')} you`,
      subjectQuiet: 'Your week on Rotavo Motors',
      heading: 'Your week on Rotavo Motors',
      cta: 'Open my dashboard',
      footnote: footnoteEn,
    },
    notification: {
      privateText: 'Open Rotavo Motors to read it.',
      genericText: 'Open Rotavo Motors to see the details.',
      cta: 'Open Rotavo Motors',
      footnote: (base) =>
        `You get this email because you turned on email alerts. Change it any time in your notification settings: ${base}/notifications/preferences`,
    },
  },
  sw: {
    buyer: {
      intro: (name) => `${habari(name)}hivi ndivyo magari uliyohifadhi yalivyobadilika wiki hii.`,
      dropOne: 'Bei imeshuka:',
      dropMany: (n) => `Bei imeshuka kwa magari ${n}:`,
      dropLine: ({ car, price, percent, url }) => `- ${car}: sasa ${price} (imeshuka ${percent}%). ${url}`,
      soldOne: 'Yaliyouzwa wiki hii:',
      soldMany: (n) => `Yaliyouzwa wiki hii (magari ${n}):`,
      more: (n) => `…na mengine ${n}.`,
      subjectDrop: (n) => (n === 1 ? 'Bei imeshuka kwa gari ulilohifadhi' : `Bei imeshuka kwa magari ${n} uliyohifadhi`),
      subjectSold: 'Gari ulilohifadhi limeuzwa',
      heading: 'Magari yako uliyohifadhi wiki hii',
      cta: 'Tazama magari yangu niliyohifadhi',
      unnamedCar: 'Gari lililohifadhiwa',
      footnote: footnoteSw,
    },
    seller: {
      intro: (name) => `${habari(name)}hii ni wiki yako kwenye Rotavo Motors.`,
      counts: ({ enquiries, offers, sold }) =>
        `Siku 7 zilizopita: maswali ${enquiries}, ofa ${offers}, yaliyouzwa ${sold}.`,
      attention: 'Yanayohitaji umakini wako:',
      promotions: ({ running, endsInDays }) =>
        `Matangazo yanayoendelea: ${running}${endsInDays !== null && endsInDays !== undefined ? ` (linalofuata linaisha baada ya siku ${endsInDays})` : ''}.`,
      spend: (kes) => `Matumizi ya matangazo katika siku 30 zilizopita: KES ${Number(kes).toLocaleString('en-KE')}.`,
      subjectAttention: (n) => `Wiki yako: mambo ${n} yanakusubiri`,
      subjectQuiet: 'Wiki yako kwenye Rotavo Motors',
      heading: 'Wiki yako kwenye Rotavo Motors',
      cta: 'Fungua dashibodi yangu',
      footnote: footnoteSw,
    },
    notification: {
      privateText: 'Fungua Rotavo Motors ili uisome.',
      genericText: 'Fungua Rotavo Motors kuona maelezo.',
      cta: 'Fungua Rotavo Motors',
      footnote: (base) =>
        `Unapata barua pepe hii kwa sababu uliwasha arifa za barua pepe. Unaweza kubadilisha wakati wowote kwenye mipangilio yako ya arifa: ${base}/notifications/preferences`,
    },
  },
};

/** The message set for a language (unknown values give English). */
function emailMessagesFor(language) {
  return MESSAGES[normaliseLanguage(language)];
}

module.exports = { emailMessagesFor, MESSAGES };

// =============================================================
// END OF FILE: backend/src/services/emailMessages.js
// PROJECT: Rotavo Motors
// =============================================================