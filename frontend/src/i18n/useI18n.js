// =============================================================
// FILE: frontend/src/i18n/useI18n.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   const { t, lang, setLang } = useI18n();
//   t('nav.browse') gives the text in the visitor's language;
//   t('home.budgetUpTo', { amount: '2M' }) fills {amount}.
//   Outside the provider (for example in an isolated test) it falls back to
//   English so a component never crashes for lack of a provider.
// =============================================================

import { useContext } from 'react';
import { I18nContext } from './i18nContext';
import { translate } from './translate';
import en from './en';

const FALLBACK = {
  lang: 'en',
  setLang: () => {},
  t: (key, vars) => translate({ en }, 'en', key, vars),
};

export default function useI18n() {
  return useContext(I18nContext) || FALLBACK;
}

// =============================================================
// END OF FILE: frontend/src/i18n/useI18n.js
// PROJECT: Rotavo Motors
// =============================================================
