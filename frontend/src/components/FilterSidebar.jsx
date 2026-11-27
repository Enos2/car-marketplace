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
//   sticky beside the results.
// =============================================================

import { useEffect, useState } from 'react';
import api from '../services/api';

export default function FilterSidebar({ filters, onChange, onReset }) {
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
    <aside className="w-full lg:w-64 shrink-0" aria-label="Filters">
      {/* Phone toggle */}
      <button
        type="button"
        className="lg:hidden w-full flex items-center justify-between card px-4 py-3 text-sm font-semibold text-graphite-900"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="filter-panel"
      >
        <span>Filters{activeCount > 0 ? ` (${activeCount})` : ''}</span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>

      <div id="filter-panel" className={`${open ? 'block' : 'hidden'} lg:block mt-3 lg:mt-0 card p-5`}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-graphite-900 uppercase tracking-wider !font-sans">Filters</h2>
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-slate hover:text-brand-500 font-semibold"
          >
            Reset
          </button>
        </div>

        {!meta ? (
          <div className="space-y-4" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-10 w-full" />)}
          </div>
        ) : (
          <div className="space-y-5">
            <Select id="f-make" label="Make" value={filters.make || ''} onChange={(v) => set('make', v)} options={meta.makes || []} />
            <Select id="f-body" label="Body type" value={filters.bodyType || ''} onChange={(v) => set('bodyType', v)} options={(meta.bodyTypes || []).map((v) => ({ value: v, label: cap(v) }))} />
            <Select id="f-fuel" label="Fuel" value={filters.fuelType || ''} onChange={(v) => set('fuelType', v)} options={(meta.fuelTypes || []).map((v) => ({ value: v, label: cap(v) }))} />
            <Select id="f-trans" label="Transmission" value={filters.transmission || ''} onChange={(v) => set('transmission', v)} options={(meta.transmissions || []).map((v) => ({ value: v, label: cap(v) }))} />
            <Select id="f-cond" label="Condition" value={filters.condition || ''} onChange={(v) => set('condition', v)} options={(meta.conditions || []).map((v) => ({ value: v, label: cap(v) }))} />
            <Select id="f-county" label="County" value={filters.county || ''} onChange={(v) => set('county', v)} options={meta.counties || []} />

            <RangeFields
              label="Year range"
              minValue={filters.minYear || ''}
              maxValue={filters.maxYear || ''}
              onMin={(v) => set('minYear', v)}
              onMax={(v) => set('maxYear', v)}
            />

            <RangeFields
              label="Price (KES)"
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
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex gap-2">
        <input
          type="number"
          inputMode="numeric"
          min="0"
          placeholder="Min"
          aria-label={`${label} minimum`}
          value={minValue}
          onChange={(e) => onMin(e.target.value)}
          className="field !py-2"
        />
        <input
          type="number"
          inputMode="numeric"
          min="0"
          placeholder="Max"
          aria-label={`${label} maximum`}
          value={maxValue}
          onChange={(e) => onMax(e.target.value)}
          className="field !py-2"
        />
      </div>
    </fieldset>
  );
}

function Select({ id, label, value, onChange, options }) {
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
        <option value="">Any</option>
        {normalized.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function cap(s) {
  return String(s).charAt(0).toUpperCase() + String(s).slice(1);
}

// =============================================================
// END OF FILE: frontend/src/components/FilterSidebar.jsx
// =============================================================
