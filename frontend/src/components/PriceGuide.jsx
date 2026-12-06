// =============================================================
// FILE: frontend/src/components/PriceGuide.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Price guide for sellers on the New listing form. Once make, model and
//   year are filled in (and the typing has paused), it asks
//   GET /api/vehicles/price-guide and shows what similar live listings
//   (same make and model, within 2 model years, same currency) cost:
//   cheapest, median, dearest and a suggested range. "Use this price" fills
//   the median into the price field. With fewer than 3 similar listings it
//   says so instead of guessing. A guide, not a valuation. Renders nothing
//   until there is something to say, and never blocks the form.
//   Props: make, model, year, currency, onUse(majorUnits).
// =============================================================

import { useEffect, useState } from 'react';
import { vehicleApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import useDebounce from '../hooks/useDebounce';

export default function PriceGuide({ make, model, year, currency, onUse }) {
  const key = [make.trim(), model.trim(), String(year), currency].join('|');
  const debounced = useDebounce(key, 600);
  const [result, setResult] = useState(null); // { key, data } | { key, failed }

  const ready = make.trim().length >= 2 && model.trim().length >= 1 && Number(year) >= 1950;

  useEffect(() => {
    const [mk, md, yr, cur] = debounced.split('|');
    if (mk.length < 2 || md.length < 1 || !(Number(yr) >= 1950)) return undefined;
    let cancelled = false;
    vehicleApi
      .priceGuide({ make: mk, model: md, year: yr, currency: cur })
      .then((r) => { if (!cancelled) setResult({ key: debounced, data: r.data }); })
      .catch(() => { if (!cancelled) setResult({ key: debounced, failed: true }); });
    return () => { cancelled = true; };
  }, [debounced]);

  if (!ready || !result || result.key !== key || result.failed) return null;
  const g = result.data;

  if (!g || !g.available) {
    return (
      <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
        Price guide: not enough similar listings yet to suggest a price.
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4" aria-label="Price guide">
      <p className="text-sm font-semibold text-zinc-900">Price guide</p>
      <p className="mt-1 text-sm text-zinc-700">
        Similar cars are listed for {formatPrice(g.suggestedLow, g.currency)} to {formatPrice(g.suggestedHigh, g.currency)}
        {' '}(median {formatPrice(g.median, g.currency)}).
      </p>
      <p className="mt-1 text-xs text-zinc-500">
        Based on {g.comparables} live listings, from {formatPrice(g.low, g.currency)} to {formatPrice(g.high, g.currency)}. A guide, not a valuation.
      </p>
      <button
        type="button"
        onClick={() => onUse(Math.round(g.median / 100))}
        className="mt-3 text-xs font-semibold text-brand-500 hover:text-brand-700"
      >
        Use the median price
      </button>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/PriceGuide.jsx
// PROJECT: Rotavo Motors
// =============================================================
