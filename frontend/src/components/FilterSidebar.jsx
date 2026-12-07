// =============================================================
// FILE: frontend/src/components/FilterSidebar.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Vehicle filter rail for the Browse page (Rotavo Motors).
//   Loads the available makes, body types, counties and so on from
//   GET /meta. On phones the filters sit inside a collapsible
//   "Filters" panel so the results stay near the top of the screen;
//   on large screens the panel is always open and the page keeps it
//   sticky beside the results. All text comes from t() (English / Kiswahili).
// =============================================================

import { useEffect, useState } from 'react';
import api from '../services/api';
import useI18n from '../i18n/useI18n';
import { enumLabel } from '../i18n/labels';

export default function FilterSidebar({ filters, onChange, onReset }) {
  const { t } = useI18n();
  const [meta, setMeta] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/meta')
      .then((r) => { if (!cancelled) setMeta(r.data.data); })
      .catch(() => { if (!cancelled) setMeta({}); });
    return () => { cancelled = true; };
  }, []);

  const set = (key, value) => {
    onChange({ ...filters, [key]: value || undefined });
  };

  const activeCount = Object.values(filters).filter(Boolean).length;

  return (
    <aside className="w-full lg:w-64 shrink-0" aria-label={t('filters.title')}>
      {/* Phone toggle */}
      <button
        type="button"
        className="lg:hidden w-full flex items-center justify-between card px-4 py-3 text-sm font-semibold text-graphite-900"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="filter-panel"
      >
        <span>{t('filters.title')}{activeCount > 0 ? ` (${activeCount})` : ''}</span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>

      <div id="filter-panel" className={`${open ? 'block' : 'hidden'} lg:block mt-3 lg:mt-0 card p-5`}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-graphite-900 uppercase tracking-wider !font-sans">{t('filters.title')}</h2>
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-slate hover:text-brand-500 font-semibold"
          >
            {t('filters.reset')}
          </button>
        </div>

        {!meta ? (
          <div className="space-y-4" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-10 w-full" />)}
          </div>
        ) : (
          <div className="space-y-5">
            <Select id="f-make" label={t('filter.make')} value={filters.make || ''} onChange={(v) => set('make', v)} options={meta.makes || []} />
            <Select id="f-body" label={t('home.bodyLabel')} value={filters.bodyType || ''} onChange={(v) => set('bodyType', v)} options={(meta.bodyTypes || []).map((v) => ({ value: v, label: enumLabel(t, 'body', v) }))} />
            <Select id="f-fuel" label={t('filter.fuel')} value={filters.fuelType || ''} onChange={(v) => set('fuelType', v)} options={(meta.fuelTypes || []).map((v) => ({ value: v, label: enumLabel(t, 'fuel', v) }))} />
            <Select id="f-trans" label={t('filters.transmission')} value={filters.transmission || ''} onChange={(v) => set('transmission', v)} options={(meta.transmissions || []).map((v) => ({ value: v, label: enumLabel(t, 'trans', v) }))} />
            <Select id="f-cond" label={t('filter.condition')} value={filters.condition || ''} onChange={(v) => set('condition', v)} options={(meta.conditions || []).map((v) => ({ value: v, label: enumLabel(t, 'cond', v) }))} />
            <Select id="f-county" label={t('filter.county')} value={filters.county || ''} onChange={(v) => set('county', v)} options={meta.counties || []} />

            <RangeFields
              label={t('filters.yearRange')}
              minValue={filters.minYear || ''}
              maxValue={filters.maxYear || ''}
              onMin={(v) => set('minYear', v)}
              onMax={(v) => set('maxYear', v)}
            />

            <RangeFields
              label={t('filters.priceRange')}
              minValue={filters.minPriceMajor || ''}
              maxValue={filters.maxPriceMajor || ''}
              onMin={(v) => set('minPriceMajor', v)}
              onMax={(v) => set('maxPriceMajor', v)}
            />
          </div>
        )}
      </div>
    </aside>
  );
}

function RangeFields({ label, minValue, maxValue, onMin, onMax }) {
  const { t } = useI18n();
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex gap-2">
        <input
          type="number"
          inputMode="numeric"
          min="0"
          placeholder={t('filters.min')}
          aria-label={t('filters.minOf', { label })}
          value={minValue}
          onChange={(e) => onMin(e.target.value)}
          className="field !py-2"
        />
        <input
          type="number"
          inputMode="numeric"
          min="0"
          placeholder={t('filters.max')}
          aria-label={t('filters.maxOf', { label })}
          value={maxValue}
          onChange={(e) => onMax(e.target.value)}
          className="field !py-2"
        />
      </div>
    </fieldset>
  );
}

function Select({ id, label, value, onChange, options }) {
  const { t } = useI18n();
  const normalized = (options || []).map((o) =>
    typeof o === 'string' ? { value: o, label: o } : o
  );
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field !py-2"
      >
        <option value="">{t('filters.any')}</option>
        {normalized.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/FilterSidebar.jsx
// PROJECT: Rotavo Motors
// =============================================================
