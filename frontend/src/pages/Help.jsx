// =============================================================
// FILE: frontend/src/pages/Help.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Help and FAQ page, plus the safety guide (#safety) with tips for
//   buyers and sellers and what Rotavo Motors does. Texts are translated
//   (English / Kiswahili) through the hp.* keys in en.pages4.js and
//   sw.pages4.js. Only list protections that exist in the code.
// =============================================================

import useI18n from '../i18n/useI18n';

const FAQ_IDS = [1, 2, 3, 4, 5];
const BUYER_TIPS = [1, 2, 3, 4, 5, 6];
const SELLER_TIPS = [1, 2, 3, 4, 5];
const WE_DO = [1, 2, 3, 4];

function TipList({ title, prefix, ids, t }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6">
      <h3 className="text-base font-bold text-zinc-900">{title}</h3>
      <ul className="mt-3 list-disc pl-5 space-y-2 text-sm text-zinc-600 leading-relaxed">
        {ids.map((n) => <li key={n}>{t(`${prefix}${n}`)}</li>)}
      </ul>
    </div>
  );
}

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

      <section id="safety" aria-labelledby="safety-title" className="mt-16 scroll-mt-24">
        <h2 id="safety-title" className="text-3xl font-extrabold text-zinc-900">{t('hp.safeTitle')}</h2>
        <p className="mt-2 text-sm text-zinc-500">{t('hp.safeSub')}</p>
        <div className="mt-6 space-y-6">
          <TipList title={t('hp.safeBuyerTitle')} prefix="hp.sb" ids={BUYER_TIPS} t={t} />
          <TipList title={t('hp.safeSellerTitle')} prefix="hp.ss" ids={SELLER_TIPS} t={t} />
          <TipList title={t('hp.safeWeTitle')} prefix="hp.sw" ids={WE_DO} t={t} />
        </div>
        <p className="mt-6 text-sm font-semibold text-zinc-700">{t('hp.safeReport')}</p>
      </section>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Help.jsx
// PROJECT: Rotavo Motors
// =============================================================