// =============================================================
// FILE: frontend/src/components/PageError.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The calm message ErrorBoundary shows when a page crashes. It is a
//   separate component because a class component cannot use the
//   translation hook. Texts come from the er.* keys (English / Kiswahili).
// =============================================================

import { Link } from 'react-router-dom';
import useI18n from '../i18n/useI18n';

export default function PageError() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-2xl px-6 py-24 text-center" role="alert">
      <p className="eyebrow eyebrow-dark">{t('er.eyebrow')}</p>
      <h1 className="mt-4 text-3xl font-extrabold text-graphite-900">{t('er.title')}</h1>
      <p className="mt-3 text-sm text-slate">{t('er.text')}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          {t('er.reload')}
        </button>
        <Link to="/" className="btn btn-outline">{t('nf.home')}</Link>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/PageError.jsx
// PROJECT: Rotavo Motors
// =============================================================