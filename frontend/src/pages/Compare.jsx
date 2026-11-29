// =============================================================
// FILE: frontend/src/pages/Compare.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Side-by-side comparison of 2 to 4 vehicles at /compare?ids=a,b,c.
//   Uses GET /api/vehicles/compare. The lowest price, lowest mileage
//   and newest year are highlighted (price only when every car is in
//   the same currency; the server does not convert currencies).
//   Vehicles that were sold or removed are listed as unavailable.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import useCompare from '../hooks/useCompare';

const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '—');

export default function Compare() {
  const [params] = useSearchParams();
  const ids = (params.get('ids') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const idsKey = ids.join(',');
  const { toggle } = useCompare();

  const [state, setState] = useState({ loading: true, error: '', data: [], missing: [], highlights: null });

  useEffect(() => {
    let cancelled = false;
    vehicleApi
      .compare(idsKey)
      .then((r) => { if (!cancelled) setState({ loading: false, error: '', data: r.data || [], missing: r.missing || [], highlights: r.highlights || null }); })
      .catch((e) => { if (!cancelled) setState({ loading: false, error: e.message, data: [], missing: [], highlights: null }); });
    return () => { cancelled = true; };
  }, [idsKey]);

  if (state.loading) return <div className="mx-auto max-w-6xl px-6 py-12"><div className="skeleton h-64 w-full" role="status" aria-label="Loading comparison" /></div>;

  if (state.error) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <p className="notice notice-error">{state.error}</p>
        <Link to="/vehicles" className="btn btn-primary mt-6">Choose vehicles</Link>
      </div>
    );
  }

  const h = state.highlights || {};
  const best = (list, id) => (list || []).includes(String(id));
  const cell = 'px-4 py-3 align-top text-sm';
  const good = 'bg-emerald-50 font-semibold text-emerald-800';

  const rows = [
    { label: 'Price', render: (v) => formatPrice(v.priceAmount, v.priceCurrency), win: (v) => best(h.lowestPrice, v._id) },
    { label: 'Year', render: (v) => v.year, win: (v) => best(h.newest, v._id) },
    { label: 'Mileage', render: (v) => `${Number(v.mileage).toLocaleString('en-KE')} ${v.mileageUnit || 'km'}`, win: (v) => best(h.lowestMileage, v._id) },
    { label: 'Condition', render: (v) => cap(v.condition) },
    { label: 'Body type', render: (v) => cap(v.bodyType) },
    { label: 'Fuel', render: (v) => cap(v.fuelType) },
    { label: 'Transmission', render: (v) => cap(v.transmission) },
    { label: 'Location', render: (v) => [v.location?.city, v.location?.county].filter(Boolean).join(', ') || '—' },
    { label: 'Seller', render: (v) => (v.seller ? `${v.seller.name}${v.seller.verificationStatus === 'verified' ? ' ✓' : ''}` : '—') },
  ];

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">Compare vehicles</h1>

      {state.missing.length > 0 && (
        <p className="notice notice-warn mt-4" role="status">
          {state.missing.length} vehicle{state.missing.length === 1 ? ' is' : 's are'} no longer available and not shown.
        </p>
      )}
      {h.sameCurrency === false && (
        <p className="notice notice-info mt-4" role="status">These vehicles are priced in different currencies, so the lowest price is not highlighted.</p>
      )}

      {state.data.length < 2 ? (
        <div className="card mt-8 p-10 text-center">
          <p className="text-sm text-slate">At least 2 available vehicles are needed to compare.</p>
          <Link to="/vehicles" className="btn btn-primary mt-4">Browse vehicles</Link>
        </div>
      ) : (
        <div className="card mt-8 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ivory-200">
                <th className="px-4 py-3 w-32" />
                {state.data.map((v) => {
                  const img = (v.images || []).find((i) => i.isPrimary) || (v.images || [])[0];
                  return (
                    <th key={v._id} className="px-4 py-3 align-top font-normal">
                      <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-ivory-200">
                        {img && <img src={img.url} alt="" className="h-full w-full object-cover" loading="lazy" />}
                      </div>
                      <Link to={`/vehicles/${v._id}`} className="mt-2 block text-sm font-bold text-graphite-900 hover:text-brand-500">
                        {v.year} {v.make} {v.model}
                      </Link>
                      <button type="button" onClick={() => toggle(String(v._id))} className="mt-1 text-xs text-slate hover:text-danger">
                        Remove from list
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-ivory-200">
                  <th scope="row" className={`${cell} text-xs uppercase tracking-wider text-slate font-semibold`}>{row.label}</th>
                  {state.data.map((v) => (
                    <td key={v._id} className={`${cell} ${row.win && row.win(v) ? good : ''}`}>
                      {row.render(v)}
                      {row.win && row.win(v) && <span className="sr-only"> (best)</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/Compare.jsx
// PROJECT: Rotavo Motors
// =============================================================
