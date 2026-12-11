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
//     - translate() and pickLanguage() behave (fallback, placeholders,
//       no prototype lookups).
//   Exits with code 1 and lists the problems when anything is wrong.
// =============================================================

import enBase from '../src/i18n/en.js';
import swBase from '../src/i18n/sw.js';
import enPages2 from '../src/i18n/en.pages2.js';
import swPages2 from '../src/i18n/sw.pages2.js';
import enPages3 from '../src/i18n/en.pages3.js';
import swPages3 from '../src/i18n/sw.pages3.js';
import enPages4 from '../src/i18n/en.pages4.js';
import swPages4 from '../src/i18n/sw.pages4.js';
import { translate, pickLanguage } from '../src/i18n/translate.js';

// The site merges the extra files on top of en.js / sw.js (see I18nProvider.jsx).
const en = { ...enBase, ...enPages2, ...enPages3, ...enPages4 };
const sw = { ...swBase, ...swPages2, ...swPages3, ...swPages4 };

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

if (problems.length) {
  console.error(`i18n check failed (${problems.length}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`i18n check passed: ${Object.keys(en).length} texts in English and Kiswahili.`);

// =============================================================
// END OF FILE: frontend/scripts/checkI18n.mjs
// PROJECT: Rotavo Motors
// =============================================================