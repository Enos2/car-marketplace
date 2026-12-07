/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/Vehicles.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Browse vehicles for Rotavo Motors: search, filters, sort and
//   pagination.
//
//   - Filters are seeded from the URL, so links such as
//     /vehicles?bodyType=suv and the Home page search box work, and
//     a filtered page can be shared. (The page is re-created when
//     the query string changes, so footer links always apply.)
//   - Active filters are shown as removable chips.
//   - Skeleton cards while loading, a helpful empty state, and
//     a sticky filter rail on large screens.
//   - A "Recently viewed" strip under the results (this browser only).
//   - All text comes from t() (English / Kiswahili).
// =============================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import VehicleCard, { VehicleCardSkeleton } from '../components/VehicleCard';
import Pagination from '../components/Pagination';
import FilterSidebar from '../components/FilterSidebar';
import useDebounce from '../hooks/useDebounce';
import Reveal from '../components/Reveal';
import RecentlyViewed from '../components/RecentlyViewed';
import useI18n from '../i18n/useI18n';
import { enumLabel, groupForFilter } from '../i18n/labels';

const EMPTY_FILTERS = {};

const FILTER_KEYS = [
  'make',
  'bodyType',
  'fuelType',
  'transmission',
  'condition',
  'county',
  'minYear',
  'maxYear',
  'minPriceMajor',
  'maxPriceMajor',
  'priceDrop',
];

// Text keys (i18n/) for the name shown on each active-filter chip.
const FILTER_LABELS = {
  make: 'filter.make',
  bodyType: 'filter.body',
  fuelType: 'filter.fuel',
  transmission: 'filter.gearbox',
  condition: 'filter.condition',
  county: 'filter.county',
  minYear: 'filter.minYear',
  maxYear: 'filter.maxYear',
  minPriceMajor: 'filter.minPrice',
  maxPriceMajor: 'filter.maxPrice',
  priceDrop: 'filter.priceDrop',
};

const SORTS = ['newest', 'best', 'price-asc', 'price-desc', 'mileage'];

function filtersFromUrl(params) {
  const out = {};
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value && value.length <= 60) out[key] = value;
  }
  return out;
}

/** Value shown on a filter chip: fixed vehicle values are translated, the rest shown as typed. */
function chipValue(t, key, value) {
  const group = groupForFilter(key);
  if (group) return enumLabel(t, group, value);
  const s = String(value);
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
}

/** Re-create the page when the query string changes (for example a footer link). */
export default function Vehicles() {
  const { search } = useLocation();
  return <VehiclesInner key={search} />;
}

function VehiclesInner() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();

  const [filters, setFilters] = useState(() => filtersFromUrl(searchParams));
  const [searchInput, setSearchInput] = useState(() => (searchParams.get('q') || '').slice(0, 100));
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState(() => {
    const s = searchParams.get('sort');
    return SORTS.includes(s) ? s : 'newest';
  });

  const [items, setItems] = useState([]);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const debouncedSearch = useDebounce(searchInput, 450);

  const query = useMemo(() => {
    const q = { page, limit: 12, sort };
    if (debouncedSearch) q.q = debouncedSearch;
    if (filters.make) q.make = filters.make;
    if (filters.bodyType) q.bodyType = filters.bodyType;
    if (filters.fuelType) q.fuelType = filters.fuelType;
    if (filters.transmission) q.transmission = filters.transmission;
    if (filters.condition) q.condition = filters.condition;
    if (filters.county) q.county = filters.county;
    if (filters.priceDrop === 'true') q.priceDrop = 'true';
    if (filters.minYear) q.minYear = filters.minYear;
    if (filters.maxYear) q.maxYear = filters.maxYear;
    if (filters.minPriceMajor) q.minPrice = Math.round(Number(filters.minPriceMajor) * 100);
    if (filters.maxPriceMajor) q.maxPrice = Math.round(Number(filters.maxPriceMajor) * 100);
    return q;
  }, [page, sort, debouncedSearch, filters]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    vehicleApi
      .list(query)
      .then((res) => {
        if (cancelled) return;
        setItems(res.data || []);
        setPages(res.pagination?.pages || 1);
        setTotal(res.pagination?.total || 0);
      })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [query]);

  useEffect(() => { setPage(1); }, [debouncedSearch, filters, sort]);

  const handleFilterChange = useCallback((next) => setFilters(next), []);
  const handleReset = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    setSearchInput('');
    setSort('newest');
  }, []);

  const removeFilter = useCallback((key) => {
    setFilters((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const activeChips = FILTER_KEYS.filter((k) => filters[k]).map((k) => ({
    key: k,
    label: k === 'priceDrop'
      ? t('browse.priceDropChip')
      : `${t(FILTER_LABELS[k])}: ${chipValue(t, k, filters[k])}`,
  }));
  const hasAnyFilter = activeChips.length > 0 || !!searchInput;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10">
      <Reveal>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow eyebrow-dark">{t('browse.eyebrow')}</p>
            <h1 className="mt-1 text-3xl sm:text-4xl font-extrabold text-graphite-900">{t('browse.title')}</h1>
            <p className="mt-1 text-sm text-slate" aria-live="polite">
              {loading ? t('common.loading') : t(total === 1 ? 'browse.countOne' : 'browse.countMany', { count: total })}
            </p>
          </div>
        </div>
      </Reveal>

      <div className="grid grid-cols-1 lg:grid-cols-[16rem_1fr] gap-8">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <FilterSidebar filters={filters} onChange={handleFilterChange} onReset={handleReset} />
        </div>

        <div>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <label className="sr-only" htmlFor="vehicle-search">{t('home.search')}</label>
            <input
              id="vehicle-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('browse.searchPlaceholder')}
              className="field flex-1"
            />
            <label className="sr-only" htmlFor="vehicle-sort">{t('browse.sortLabel')}</label>
            <select
              id="vehicle-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="field sm:w-56"
            >
              <option value="newest">{t('browse.sortNewest')}</option>
              <option value="best">{t('home.bestMatch')}</option>
              <option value="price-asc">{t('browse.sortPriceAsc')}</option>
              <option value="price-desc">{t('browse.sortPriceDesc')}</option>
              <option value="mileage">{t('browse.sortMileage')}</option>
            </select>
          </div>

          {activeChips.length > 0 && (
            <ul className="mb-5 flex flex-wrap gap-2" aria-label={t('browse.activeFilters')}>
              {activeChips.map((chip) => (
                <li key={chip.key}>
                  <button
                    type="button"
                    onClick={() => removeFilter(chip.key)}
                    className="inline-flex items-center gap-2 rounded-full bg-graphite-900 text-white text-xs font-medium pl-3 pr-2 py-1.5 hover:bg-graphite-700"
                    aria-label={t('browse.removeFilter', { label: chip.label })}
                  >
                    {chip.label}
                    <span aria-hidden="true" className="text-base leading-none">×</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={handleReset} className="text-xs font-semibold text-brand-500 hover:text-brand-700 px-2 py-1.5">
                  {t('browse.clearAll')}
                </button>
              </li>
            </ul>
          )}

          {error && (
            <div className="notice notice-error" role="alert">
              {t('home.loadError', { message: error })}
            </div>
          )}

          {loading && items.length === 0 && !error && (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => <VehicleCardSkeleton key={i} />)}
            </div>
          )}

          {!error && !loading && items.length === 0 && (
            <div className="card p-10 text-center">
              <h2 className="text-lg font-bold text-graphite-900">{t('browse.emptyTitle')}</h2>
              <p className="mt-2 text-sm text-slate">
                {t('browse.emptyText')}
              </p>
              {hasAnyFilter && (
                <button type="button" onClick={handleReset} className="btn btn-dark mt-5">
                  {t('browse.clearFilters')}
                </button>
              )}
            </div>
          )}

          {!error && items.length > 0 && (
            <div className={`grid gap-6 sm:grid-cols-2 xl:grid-cols-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
              {items.map((v, i) => (
                <Reveal key={v._id} delay={(i % 3) * 40}>
                  <VehicleCard vehicle={v} />
                </Reveal>
              ))}
            </div>
          )}

          <Pagination page={page} pages={pages} onChange={setPage} />

          <RecentlyViewed />
        </div>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Vehicles.jsx
// PROJECT: Rotavo Motors
// =============================================================
