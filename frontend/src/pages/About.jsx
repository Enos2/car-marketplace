// =============================================================
// FILE: frontend/src/pages/About.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   About Rotavo Motors: what the platform is, what it is not, and
//   how it keeps buyers and sellers safe. Claims here must stay
//   true to what the system actually does. Texts are translated
//   (English / Kiswahili) through the ab.* keys.
// =============================================================

import useI18n from '../i18n/useI18n';

const PILLARS = [1, 2, 3];
const SAFETY = [1, 2, 3, 4];

export default function About() {
  const { t } = useI18n();

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-16">
      <p className="eyebrow eyebrow-dark">{t('ab.eyebrow')}</p>
      <h1 className="mt-2 text-4xl font-extrabold text-graphite-900">{t('ab.title')}</h1>

      <div className="mt-8 space-y-5 text-base text-graphite-700 leading-relaxed">
        <p>{t('ab.p1')}</p>
        <p>{t('ab.p2')}</p>
        <p>
          {t('ab.p3a')} <strong>{t('ab.p3b')}</strong>
        </p>
      </div>

      <div className="mt-12 grid sm:grid-cols-3 gap-4">
        {PILLARS.map((n) => (
          <div key={n} className="card p-5">
            <p className="font-display text-xl font-bold text-graphite-900">{t(`ab.pil${n}.t`)}</p>
            <p className="mt-2 text-sm text-slate leading-relaxed">{t(`ab.pil${n}.d`)}</p>
          </div>
        ))}
      </div>

      <div className="mt-12 panel-dark on-dark p-8">
        <p className="eyebrow">{t('ab.protect')}</p>
        <ul className="mt-4 space-y-3 text-sm text-zinc-300 leading-relaxed list-disc pl-5">
          {SAFETY.map((n) => (
            <li key={n}>{t(`ab.s${n}`)}</li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-zinc-500">{t('ab.risk')}</p>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/About.jsx
// PROJECT: Rotavo Motors
// =============================================================