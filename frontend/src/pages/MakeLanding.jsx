/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/MakeLanding.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Landing page for one make at /cars/:make (for example /cars/toyota or
//   /cars/land-rover), listed in the sitemap so search engines can find
//   it. Shows a clear heading and page title, how many cars are for sale,
//   the newest listings, and a link to the full search with the make
//   filter. A make with no listings shows a friendly message and a link
//   to all cars. The address is turned back into a make name by trying
//   the hyphenated form first ("mercedes-benz") and then with spaces
//   ("land rover"). All text comes from t() (English / Kiswahili).
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import VehicleCard, { VehicleCardSkeleton } from '../components/VehicleCard';
import usePageTitle from '../hooks/usePageTitle';
import useI18n from '../i18n/useI18n';

const LIMIT = 12;

function displayName(slug) {
  return String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function load(slug) {
  const clean = String(slug || '').toLowerCase().slice(0, 40);
  const tries = [clean];
  if (clean.includes('-')) tries.push(clean.replace(/-/g, ' '));
  for (const make of tries) {
    const r = await vehicleApi.list({ make, limit: LIMIT, sort: 'newest' });
    const items = r.data || [];
    if (items.length > 0) {
      const total = (r.pagination && r.pagination.total) || items.length;
      return { make: items[0].make || displayName(make), items, total };
    }
  }
  return { make: displayName(clean), items: [], total: 0 };
}

export default function MakeLanding() {
  const { make: slug } = useParams();
  const { t } = useI18n();
  const [state, setState] = useState({ loading: true, make: displayName(slug), items: [], total: 0, error: '' });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    load(slug)
      .then((r) => { if (!cancelled) setState({ loading: false, error: '', ...r }); })
      .catch((e) => { if (!cancelled) setState({ loading: false, make: displayName(slug), items: [], total: 0, error: e.message }); });
    return () => { cancelled = true; };
  }, [slug]);

  const { make, items, total, loading, error } = state;
  usePageTitle(
    t('mk.title', { make }),
    total > 0 ? t('mk.metaDesc', { make, n: total }) : t('mk.metaNone', { make })
  );

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">{t('mk.title', { make })}</h1>
      {!loading && !error && (
        <p className="mt-2 text-sm text-slate">
          {total === 0 ? t('mk.none', { make }) : total === 1 ? t('mk.count1', { make }) : t('mk.countN', { make, n: total })}
        </p>
      )}

      {error && <p className="notice notice-error mt-6" role="alert">{error}</p>}

      {loading && (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label={t('mk.loading')}>
          {[0, 1, 2].map((i) => <VehicleCardSkeleton key={i} />)}
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((v) => <VehicleCard key={v._id} vehicle={v} />)}
        </div>
      )}

      {!loading && (
        <p className="mt-10">
          <Link
            to={items.length > 0 ? `/vehicles?make=${encodeURIComponent(make)}` : '/vehicles'}
            className="btn btn-primary"
          >
            {items.length > 0 ? t('mk.seeAll', { make }) : t('mk.browseAll')}
          </Link>
        </p>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/MakeLanding.jsx
// PROJECT: Rotavo Motors
// =============================================================