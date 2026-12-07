// =============================================================
// FILE: frontend/src/components/LanguageSwitcher.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Small EN | SW toggle for the header. The current language is marked with
//   aria-pressed so screen readers announce it; each button names its own
//   language in that language (English, Kiswahili).
// =============================================================

import useI18n from '../i18n/useI18n';

const OPTIONS = [
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'sw', short: 'SW', name: 'Kiswahili' },
];

export default function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="flex items-center rounded-lg border border-graphite-700 text-xs font-semibold" role="group" aria-label={t('lang.label')}>
      {OPTIONS.map((o) => (
        <button
          key={o.code}
          type="button"
          lang={o.code}
          title={o.name}
          aria-label={o.name}
          aria-pressed={lang === o.code}
          onClick={() => setLang(o.code)}
          className={`px-2 py-1.5 first:rounded-l-[7px] last:rounded-r-[7px] ${
            lang === o.code ? 'bg-white text-graphite-900' : 'text-zinc-300 hover:text-white'
          }`}
        >
          {o.short}
        </button>
      ))}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/LanguageSwitcher.jsx
// PROJECT: Rotavo Motors
// =============================================================
