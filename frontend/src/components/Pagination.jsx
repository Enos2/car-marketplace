// =============================================================
// FILE: frontend/src/components/Pagination.jsx
// PROJECT: Rotavo Motors
// =============================================================

import useI18n from '../i18n/useI18n';

export default function Pagination({ page, pages, onChange }) {
  const { t } = useI18n();
  if (!pages || pages <= 1) return null;

  const goto = (p) => {
    if (p < 1 || p > pages || p === page) return;
    onChange(p);
  };

  return (
    <nav className="mt-10 flex items-center justify-between border-t border-ivory-200 pt-6" aria-label={t('page.label')}>
      <button
        type="button"
        onClick={() => goto(page - 1)}
        disabled={page <= 1}
        className="text-sm text-graphite-700 hover:text-graphite-900 font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {t('page.previous')}
      </button>

      <span className="text-sm text-slate">
        {t('page.of', { page, pages })}
      </span>

      <button
        type="button"
        onClick={() => goto(page + 1)}
        disabled={page >= pages}
        className="text-sm text-graphite-700 hover:text-graphite-900 font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {t('page.next')}
      </button>
    </nav>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/Pagination.jsx
// =============================================================