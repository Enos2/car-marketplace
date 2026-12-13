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
import useI18n from '../i18n/useI18n';
import { enumLabel } from '../i18n/labels';

export default function Compare() {
  const { t, lang } = useI18n();
  const locale = lang === 'sw' ? 'sw-KE' : 'en-KE';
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

  if (state.loading) return <div className="mx-auto max-w-6xl px-6 py-12"><div className="skeleton h-64 w-full" role="status" aria-label={t('cmp.loading')} /></div>;

  if (state.error) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <p className="notice notice-error">{state.error}</p>
        <Link to="/vehicles" className="btn btn-primary mt-6">{t('cmp.choose')}</Link>
      </div>
    );
  }

  const h = state.highlights || {};
  const best = (list, id) => (list || []).includes(String(id));
  const cell = 'px-4 py-3 align-top text-sm';
  const good = 'bg-emerald-50 font-semibold text-emerald-800';

  const rows = [
    { label: t('cmp.price'), render: (v) => formatPrice(v.priceAmount, v.priceCurrency), win: (v) => best(h.lowestPrice, v._id) },
    { label: t('cmp.year'), render: (v) => v.year, win: (v) => best(h.newest, v._id) },
    { label: t('cmp.mileage'), render: (v) => `${Number(v.mileage).toLocaleString(locale)} ${v.mileageUnit || 'km'}`, win: (v) => best(h.lowestMileage, v._id) },
    { label: t('cmp.condition'), render: (v) => enumLabel(t, 'cond', v.condition) },
    { label: t('cmp.body'), render: (v) => enumLabel(t, 'body', v.bodyType) },
    { label: t('cmp.fuel'), render: (v) => enumLabel(t, 'fuel', v.fuelType) },
    { label: t('cmp.trans'), render: (v) => enumLabel(t, 'trans', v.transmission) },
    { label: t('cmp.location'), render: (v) => [v.location?.city, v.location?.county].filter(Boolean).join(', ') || '—' },
    { label: t('cmp.seller'), render: (v) => (v.seller ? `${v.seller.name}${v.seller.verificationStatus === 'verified' ? ' ✓' : ''}` : '—') },
  ];

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-3xl font-extrabold text-graphite-900">{t('cmp.title')}</h1>

      {state.missing.length > 0 && (
        <p className="notice notice-warn mt-4" role="status">
          {state.missing.length === 1 ? t('cmp.gone1') : t('cmp.goneN', { n: state.missing.length })}
        </p>
      )}
      {h.sameCurrency === false && (
        <p className="notice notice-info mt-4" role="status">{t('cmp.currencies')}</p>
      )}

      {state.data.length < 2 ? (
        <div className="card mt-8 p-10 text-center">
          <p className="text-sm text-slate">{t('cmp.need2')}</p>
          <Link to="/vehicles" className="btn btn-primary mt-4">{t('cmp.browse')}</Link>
        </div>
      ) : (
        <div className="card mt-8 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ivory-200">
                <th className="px-4 py-3 w-32"><span className="sr-only">{t('cmp.specHeader')}</span></th>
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
                        {t('cmp.remove')}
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
                      {row.win && row.win(v) && <span className="sr-only">{t('cmp.best')}</span>}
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