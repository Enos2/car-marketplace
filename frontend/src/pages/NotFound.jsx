// =============================================================
// FILE: frontend/src/pages/NotFound.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Shown for any address that matches no route (404). Texts are
//   translated (English / Kiswahili) through the nf.* keys.
// =============================================================

import { Link } from 'react-router-dom';
import useI18n from '../i18n/useI18n';

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-2xl px-6 py-24 text-center">
      <p className="eyebrow eyebrow-dark">404</p>
      <h1 className="mt-4 text-4xl font-extrabold text-graphite-900">{t('nf.title')}</h1>
      <p className="mt-3 text-sm text-slate">{t('nf.text')}</p>
      <Link to="/" className="btn btn-primary mt-8">
        {t('nf.home')}
      </Link>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/NotFound.jsx
// PROJECT: Rotavo Motors
// =============================================================