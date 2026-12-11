// =============================================================
// FILE: frontend/src/components/CompareBar.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Slim bar fixed to the bottom of the screen that appears once a
//   visitor has chosen at least one vehicle to compare. Shows how
//   many are chosen, a Compare button (needs 2 or more) and Clear.
//   Texts are translated (English / Kiswahili).
// =============================================================

import { Link, useLocation } from 'react-router-dom';
import useCompare from '../hooks/useCompare';
import useI18n from '../i18n/useI18n';

export default function CompareBar() {
  const { t } = useI18n();
  const { ids, max, clear } = useCompare();
  const { pathname } = useLocation();
  if (ids.length === 0 || pathname === '/compare') return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-graphite-700 bg-graphite-900 text-white" role="region" aria-label={t('cb.region')}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <p className="text-sm">
          <span className="font-semibold">{t('cb.selected', { n: ids.length, max })}</span>
          {ids.length < 2 && <span className="text-zinc-400">{t('cb.atLeast')}</span>}
        </p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={clear} className="text-sm text-zinc-300 hover:text-white">{t('cb.clear')}</button>
          {ids.length >= 2 ? (
            <Link to={`/compare?ids=${ids.join(',')}`} className="btn btn-primary !py-2">{t('cb.compare')}</Link>
          ) : (
            <span className="btn btn-primary !py-2 opacity-50" aria-disabled="true">{t('cb.compare')}</span>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/CompareBar.jsx
// PROJECT: Rotavo Motors
// =============================================================