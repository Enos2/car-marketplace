// =============================================================
// FILE: frontend/src/pages/Help.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Help and FAQ page. Texts are translated (English / Kiswahili)
//   through the hp.* keys in en.pages4.js and sw.pages4.js.
// =============================================================

import useI18n from '../i18n/useI18n';

const FAQ_IDS = [1, 2, 3, 4, 5];

export default function Help() {
  const { t } = useI18n();

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-extrabold text-zinc-900">{t('hp.title')}</h1>
      <p className="mt-2 text-sm text-zinc-500">{t('hp.sub')}</p>

      <div className="mt-10 space-y-6">
        {FAQ_IDS.map((n) => (
          <div key={n} className="rounded-xl border border-zinc-200 bg-white p-6">
            <h2 className="text-base font-bold text-zinc-900">{t(`hp.q${n}`)}</h2>
            <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{t(`hp.a${n}`)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Help.jsx
// PROJECT: Rotavo Motors
// =============================================================