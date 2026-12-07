// =============================================================
// FILE: frontend/src/components/RecentlyViewed.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Pick up where you left off": up to 4 cars the visitor opened lately,
//   shown under the results on the Browse page. The ids live only in this
//   browser (utils/recentlyViewed.js); the page asks
//   GET /api/vehicles/recent?ids= to show the ones still for sale and
//   forgets the ones that are gone. Shows nothing when there is nothing to
//   show, and a failure is silent: it must never get in the way of browsing.
//   A "Clear" button wipes the list.
// =============================================================

import { useState } from 'react';
import { vehicleApi } from '../services/api';
import VehicleCard from './VehicleCard';
import useI18n from '../i18n/useI18n';
import { clearViewed, forgetViewed, getRecentlyViewed } from '../utils/recentlyViewed';

const SHOWN = 4;

export default function RecentlyViewed() {
  const { t } = useI18n();
  const [items, setItems] = useState([]);
  const [started, setStarted] = useState(false);

  // Start the lookup once, on first render, without setting state during render.
  if (!started) {
    setStarted(true);
    const ids = getRecentlyViewed();
    if (ids.length) {
      vehicleApi
        .recent(ids)
        .then((res) => {
          if (res.gone && res.gone.length) forgetViewed(res.gone);
          setItems((res.data || []).slice(0, SHOWN));
        })
        .catch(() => {});
    }
  }

  if (items.length === 0) return null;

  return (
    <section className="mt-12" aria-label={t('browse.recent')}>
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 className="text-xl font-extrabold text-graphite-900">{t('browse.recent')}</h2>
        <button
          type="button"
          onClick={() => { clearViewed(); setItems([]); }}
          className="text-xs font-semibold text-brand-500 hover:text-brand-700"
        >
          {t('browse.recentClear')}
        </button>
      </div>
      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((v) => <VehicleCard key={v._id} vehicle={v} />)}
      </div>
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/RecentlyViewed.jsx
// PROJECT: Rotavo Motors
// =============================================================
