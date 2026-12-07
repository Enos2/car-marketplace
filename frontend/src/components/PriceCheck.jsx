// =============================================================
// FILE: frontend/src/components/PriceCheck.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Price check" section of the vehicle page. Two honest views of the price:
//     1. Market range: where this car sits between the cheapest and dearest
//        similar listing (same make and model, within 2 model years, same
//        currency), with the median marked. Hidden when there are too few
//        similar listings (the API says available: false).
//     2. Price history: every price change the seller made, newest first,
//        with a small line chart. Hidden when the price never changed.
//   Both are a guide, not a valuation. Data comes from
//   GET /api/vehicles/:id/market and GET /api/vehicles/:id/price-history.
//   Props: vehicle (public listing), market (the API's data or null).
// =============================================================

import { useEffect, useState } from 'react';
import { vehicleApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import useI18n from '../i18n/useI18n';

function pct(value, low, high) {
  if (!(high > low)) return 50;
  return Math.max(0, Math.min(100, ((value - low) / (high - low)) * 100));
}

function dateLabel(d) {
  const t = new Date(d);
  return Number.isNaN(t.getTime())
    ? ''
    : t.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Sparkline({ points }) {
  const { t } = useI18n();
  const w = 240;
  const h = 56;
  const values = points.map((p) => p.amount);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = points.length > 1 ? w / (points.length - 1) : 0;
  const coords = points.map((p, i) => `${(i * step).toFixed(1)},${(h - 6 - ((p.amount - min) / span) * (h - 12)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-xs h-14" role="img" aria-label={t('price.overTime')}>
      <polyline points={coords.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="text-graphite-700" />
      {coords.map((c, i) => {
        const [x, y] = c.split(',');
        return <circle key={i} cx={x} cy={y} r={i === coords.length - 1 ? 3.5 : 2.5} className="fill-graphite-900" />;
      })}
    </svg>
  );
}

export default function PriceCheck({ vehicle, market }) {
  const { t } = useI18n();
  const [history, setHistory] = useState([]);
  const id = vehicle._id;

  useEffect(() => {
    let cancelled = false;
    vehicleApi
      .priceHistory(id)
      .then((r) => { if (!cancelled) setHistory((r.data && r.data.history) || []); })
      .catch(() => { if (!cancelled) setHistory([]); });
    return () => { cancelled = true; };
  }, [id]);

  const hasMarket = market && market.available;
  const sameCurrency = history.filter((h) => h.currency === vehicle.priceCurrency);
  const hasHistory = sameCurrency.length >= 2;
  if (!hasMarket && !hasHistory) return null;

  const cur = vehicle.priceCurrency;
  const rows = [...sameCurrency].reverse();

  return (
    <section className="mt-12" aria-label={t('price.title')}>
      <h2 className="text-2xl font-extrabold text-zinc-900">{t('price.title')}</h2>

      {hasMarket && (
        <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-5">
          <p className="text-sm text-zinc-700">
            {t('price.compared', { count: market.comparables })}
          </p>
          <div className="relative mt-6 mb-2 h-2 rounded-full bg-zinc-200">
            <span
              className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-zinc-500"
              style={{ left: `${pct(market.median, market.low, market.high)}%` }}
              title={t('price.median')}
            />
            <span
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-500 shadow"
              style={{ left: `${pct(vehicle.priceAmount, market.low, market.high)}%` }}
              title={t('price.thisCar')}
            />
          </div>
          <div className="flex justify-between text-xs text-zinc-500">
            <span>{formatPrice(market.low, cur)}</span>
            <span>{t('price.medianValue', { amount: formatPrice(market.median, cur) })}</span>
            <span>{formatPrice(market.high, cur)}</span>
          </div>
          <p className="mt-3 text-xs text-zinc-500">{t('price.guide')}</p>
        </div>
      )}

      {hasHistory && (
        <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-5">
          <p className="text-sm font-semibold text-zinc-900">{t('price.history')}</p>
          <div className="mt-3"><Sparkline points={sameCurrency} /></div>
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {rows.map((h, i) => {
              const older = rows[i + 1];
              const diff = older ? h.amount - older.amount : 0;
              return (
                <li key={`${h.at}-${i}`} className="flex items-center justify-between py-2">
                  <span className="text-zinc-500">{dateLabel(h.at)}</span>
                  <span className="font-medium text-zinc-900">
                    {formatPrice(h.amount, cur)}
                    {diff !== 0 && (
                      <span className={`ml-2 text-xs font-semibold ${diff < 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {diff < 0 ? '▼' : '▲'} {formatPrice(Math.abs(diff), cur)}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/PriceCheck.jsx
// PROJECT: Rotavo Motors
// =============================================================
