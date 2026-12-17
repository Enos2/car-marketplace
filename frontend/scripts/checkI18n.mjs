// =============================================================
// FILE: frontend/scripts/checkI18n.mjs
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   `npm run check:i18n` makes sure the Kiswahili text is complete and safe:
//     - every English key exists in Kiswahili and the other way round;
//     - no value is empty;
//     - the {placeholders} in each pair of texts match exactly, so a
//       translation can never lose or rename a value;
//     - every known server error message has a Kiswahili twin;
//     - every browser-tab title key exists in both languages;
//     - every text the pages ask for by name, t('some.key'), exists in both
//       languages, and every t(`prefix${x}`) has at least one key with that
//       prefix, so a typo never shows a raw key on screen;
//     - translate() and pickLanguage() behave (fallback, placeholders,
//       no prototype lookups).
//   Exits with code 1 and lists the problems when anything is wrong.
// =============================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import enBase from '../src/i18n/en.js';
import swBase from '../src/i18n/sw.js';
import enPages2 from '../src/i18n/en.pages2.js';
import swPages2 from '../src/i18n/sw.pages2.js';
import enPages3 from '../src/i18n/en.pages3.js';
import swPages3 from '../src/i18n/sw.pages3.js';
import enPages4 from '../src/i18n/en.pages4.js';
import swPages4 from '../src/i18n/sw.pages4.js';
import enPages5 from '../src/i18n/en.pages5.js';
import swPages5 from '../src/i18n/sw.pages5.js';
import { translate, pickLanguage } from '../src/i18n/translate.js';
import { titleKeyFor, ROUTE_TITLE_KEYS } from '../src/i18n/routeTitles.js';
import { SERVER_MESSAGES, localizeMessage, localizeNotificationTitle, localizeNotificationBody, localizeDetails } from '../src/i18n/serverMessages.js';

// The site merges the extra files on top of en.js / sw.js (see I18nProvider.jsx).
const en = { ...enBase, ...enPages2, ...enPages3, ...enPages4, ...enPages5 };
const sw = { ...swBase, ...swPages2, ...swPages3, ...swPages4, ...swPages5 };

const problems = [];
const placeholders = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');

for (const key of Object.keys(en)) {
  if (!(key in sw)) problems.push(`missing in sw: ${key}`);
}
for (const key of Object.keys(sw)) {
  if (!(key in en)) problems.push(`extra in sw (not in en): ${key}`);
}
for (const [name, dict] of [['en', en], ['sw', sw]]) {
  for (const [key, value] of Object.entries(dict)) {
    if (typeof value !== 'string' || value.trim() === '') problems.push(`empty text: ${name}.${key}`);
  }
}
for (const key of Object.keys(en)) {
  if (key in sw && placeholders(en[key]) !== placeholders(sw[key])) {
    problems.push(`placeholders differ: ${key}  en[${placeholders(en[key])}] sw[${placeholders(sw[key])}]`);
  }
}

// Every text a page asks for by name must exist. Scans src/ (not the dictionaries themselves).
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === 'i18n' ? [] : sourceFiles(path.join(dir, e.name));
    return /\.jsx?$/.test(e.name) ? [path.join(dir, e.name)] : [];
  });
}
let namedKeys = 0;
for (const file of sourceFiles(SRC)) {
  const text = fs.readFileSync(file, 'utf8');
  const where = path.relative(SRC, file);
  for (const m of text.matchAll(/(?<![\w.])t\(\s*(['"])([A-Za-z][\w.-]*)\1/g)) {
    namedKeys += 1;
    if (!(m[2] in en)) problems.push(`${where}: t('${m[2]}') is not in the English texts`);
    else if (!(m[2] in sw)) problems.push(`${where}: t('${m[2]}') is not in the Kiswahili texts`);
  }
  for (const m of text.matchAll(/(?<![\w.])t\(\s*`([A-Za-z][\w.-]*)\$\{/g)) {
    namedKeys += 1;
    if (!Object.keys(en).some((k) => k.startsWith(m[1]))) problems.push(`${where}: t(\`${m[1]}\${...}\`) matches no English text`);
  }
}
if (namedKeys < 200) problems.push(`self-check failed: only ${namedKeys} named texts found in src/ (scan broken?)`);

const dicts = { en: { a: 'Hi {name}', only: 'English only' }, sw: { a: 'Habari {name}' } };
const expect = (label, actual, wanted) => { if (actual !== wanted) problems.push(`self-check failed: ${label} (got ${JSON.stringify(actual)})`); };
expect('translate sw', translate(dicts, 'sw', 'a', { name: 'Amina' }), 'Habari Amina');
expect('fallback to en', translate(dicts, 'sw', 'only'), 'English only');
expect('unknown key', translate(dicts, 'sw', 'nope'), 'nope');
expect('no prototype lookup', translate(dicts, 'en', 'constructor'), 'constructor');
expect('missing var kept', translate(dicts, 'en', 'a', {}), 'Hi {name}');
expect('pick stored', pickLanguage('sw', 'en-US'), 'sw');
expect('pick browser', pickLanguage(null, 'sw-KE'), 'sw');
expect('pick default', pickLanguage('fr', 'fr-FR'), 'en');

for (const [english, kiswahili] of Object.entries(SERVER_MESSAGES)) {
  if (typeof kiswahili !== 'string' || kiswahili.trim() === '') problems.push(`empty server message translation: ${english}`);
  if (kiswahili === english) problems.push(`server message not translated: ${english}`);
}
expect('server message sw', localizeMessage('Vehicle not found', 'sw'), 'Gari halikupatikana.');
expect('server message en', localizeMessage('Vehicle not found', 'en'), 'Vehicle not found');
expect('server message unknown', localizeMessage('Some new message', 'sw'), 'Some new message');
expect('server message prototype', localizeMessage('constructor', 'sw'), 'constructor');
expect('notif title fixed', localizeNotificationTitle('New message', 'sw'), 'Ujumbe mpya');
expect('notif title stars', localizeNotificationTitle('New 5-star review', 'sw'), 'Maoni mapya ya nyota 5');
expect('notif title match', localizeNotificationTitle('New match: 2018 Toyota Prado', 'sw'), 'Inayolingana mpya: 2018 Toyota Prado');
expect('notif title drop', localizeNotificationTitle('Price drop: Mazda CX-5', 'sw'), 'Bei imeshuka: Mazda CX-5');
expect('notif title en', localizeNotificationTitle('New message', 'en'), 'New message');
expect('notif title unknown', localizeNotificationTitle('Something else', 'sw'), 'Something else');
expect('notif body bid', localizeNotificationBody('Someone placed a higher bid on "2018 Prado".', 'sw'), 'Mtu ameweka zabuni ya juu zaidi kwenye "2018 Prado".');
expect('notif body en', localizeNotificationBody('Someone placed a higher bid on "2018 Prado".', 'en'), 'Someone placed a higher bid on "2018 Prado".');
expect('notif body unknown', localizeNotificationBody('Something unexpected happened.', 'sw'), 'Something unexpected happened.');
expect('details sw', localizeDetails([{ field: 'email', message: 'Enter a valid email' }], 'sw')[0].message, 'Weka barua pepe halali.');
expect('details en', localizeDetails([{ field: 'email', message: 'Enter a valid email' }], 'en')[0].message, 'Enter a valid email');
expect('details null', localizeDetails(null, 'sw'), null);

for (const key of ROUTE_TITLE_KEYS) {
  if (!(key in en) || !(key in sw)) problems.push(`page title key missing a translation: ${key}`);
}
expect('title home', titleKeyFor('/'), null);
expect('title vehicles', titleKeyFor('/vehicles'), 'title.vehicles');
expect('title trailing slash', titleKeyFor('/vehicles/'), 'title.vehicles');
expect('title car page left to the page', titleKeyFor('/vehicles/abc123'), null);
expect('title make page left to the page', titleKeyFor('/cars/toyota'), null);
expect('title contact', titleKeyFor('/vehicles/abc/contact'), 'title.contact');
expect('title seller area', titleKeyFor('/seller/listings/new'), 'title.sellerArea');
expect('title admin area', titleKeyFor('/admin/users'), 'title.adminArea');
expect('title dealer', titleKeyFor('/dealers/acme'), 'title.seller');
expect('title unknown', titleKeyFor('/no-such-page'), 'title.notFound');
expect('title prototype name', titleKeyFor('/constructor'), 'title.notFound');

if (problems.length) {
  console.error(`i18n check failed (${problems.length}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`i18n check passed: ${Object.keys(en).length} texts in English and Kiswahili.`);

// =============================================================
// END OF FILE: frontend/scripts/checkI18n.mjs
// PROJECT: Rotavo Motors
// =============================================================