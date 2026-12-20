// =============================================================
// FILE: backend/src/services/languagePrefs.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The languages the server can write emails and alerts in, and the
//   rules for choosing one. Anything that is not exactly "en" or "sw"
//   becomes English, so a missing, old or tampered value can never
//   break a message.
// =============================================================

'use strict';

const LANGUAGES = Object.freeze(['en', 'sw']);
const DEFAULT_LANGUAGE = 'en';

/** "sw" stays "sw"; everything else (including "SW", null, objects) becomes "en". */
function normaliseLanguage(value) {
  return value === 'sw' ? 'sw' : DEFAULT_LANGUAGE;
}

/** The language to write to a person in, from their account record. */
function languageOf(user) {
  return normaliseLanguage(user && user.language);
}

/** Is this exactly one of the supported codes (for validating a request)? */
function isSupported(value) {
  return typeof value === 'string' && LANGUAGES.includes(value);
}

module.exports = { LANGUAGES, DEFAULT_LANGUAGE, normaliseLanguage, languageOf, isSupported };

// =============================================================
// END OF FILE: backend/src/services/languagePrefs.js
// PROJECT: Rotavo Motors
// =============================================================