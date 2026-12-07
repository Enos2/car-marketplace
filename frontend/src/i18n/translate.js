// =============================================================
// FILE: frontend/src/i18n/translate.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Pure translation helpers (no React), so they are easy to check.
//
//   translate(dictionaries, lang, key, vars)
//     Looks the key up in the chosen language, falls back to English, and
//     as a last resort returns the key itself so a missing translation
//     shows up as an obvious key instead of a blank. {name} placeholders
//     are replaced from vars. Values are inserted as plain text.
//   pickLanguage(stored, browserLanguage)
//     A saved choice wins; otherwise Swahili browsers get Swahili; every
//     other case is English.
// =============================================================

export const LANGUAGES = ['en', 'sw'];
export const DEFAULT_LANGUAGE = 'en';

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

export function translate(dictionaries, lang, key, vars) {
  const primary = dictionaries[lang] || {};
  const fallback = dictionaries[DEFAULT_LANGUAGE] || {};
  let text = has(primary, key) ? primary[key] : has(fallback, key) ? fallback[key] : key;
  if (vars && typeof text === 'string') {
    text = text.replace(/\{(\w+)\}/g, (m, name) => (has(vars, name) ? String(vars[name]) : m));
  }
  return text;
}

export function pickLanguage(stored, browserLanguage) {
  if (LANGUAGES.includes(stored)) return stored;
  const b = String(browserLanguage || '').toLowerCase();
  return b.startsWith('sw') ? 'sw' : DEFAULT_LANGUAGE;
}

// =============================================================
// END OF FILE: frontend/src/i18n/translate.js
// PROJECT: Rotavo Motors
// =============================================================
