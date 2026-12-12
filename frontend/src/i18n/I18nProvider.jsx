// =============================================================
// FILE: frontend/src/i18n/I18nProvider.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Holds the visitor's language (English or Kiswahili).
//     - First visit: Swahili browsers get Kiswahili, everyone else English.
//     - The choice is remembered in this browser only (localStorage key
//       rm:lang; nothing is sent to the server). Storage can be blocked, so
//       every read and write is wrapped and the site still works without it.
//     - <html lang> is kept in step, for screen readers and search engines.
//   Provides { lang, setLang, t } through useI18n().
//   The texts come from en.js / sw.js plus the extra files en.pages2.js,
//   en.pages3.js, en.pages4.js, en.pages5.js (and the sw.* twins), merged on top.
// =============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import { I18nContext } from './i18nContext';
import { LANGUAGES, pickLanguage, translate } from './translate';
import en from './en';
import sw from './sw';
import enPages2 from './en.pages2';
import swPages2 from './sw.pages2';
import enPages3 from './en.pages3';
import swPages3 from './sw.pages3';
import enPages4 from './en.pages4';
import swPages4 from './sw.pages4';
import enPages5 from './en.pages5';
import swPages5 from './sw.pages5';

const DICTIONARIES = {
  en: { ...en, ...enPages2, ...enPages3, ...enPages4, ...enPages5 },
  sw: { ...sw, ...swPages2, ...swPages3, ...swPages4, ...swPages5 },
};
const STORAGE_KEY = 'rm:lang';

function initialLanguage() {
  let stored = null;
  try { stored = window.localStorage.getItem(STORAGE_KEY); } catch { /* storage blocked */ }
  return pickLanguage(stored, typeof navigator !== 'undefined' ? navigator.language : '');
}

export default function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next) => {
    if (!LANGUAGES.includes(next)) return;
    setLangState(next);
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* storage blocked */ }
  }, []);

  const value = useMemo(
    () => ({ lang, setLang, t: (key, vars) => translate(DICTIONARIES, lang, key, vars) }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// =============================================================
// END OF FILE: frontend/src/i18n/I18nProvider.jsx
// PROJECT: Rotavo Motors
// =============================================================