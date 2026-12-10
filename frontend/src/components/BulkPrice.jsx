/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/components/BulkPrice.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Change prices in bulk" for sellers and dealers (shown on the import
//   page). Pick listings (up to 50 of your newest), type a percent from
//   -50 to 50, press Preview to see each old and new price, then Apply.
//   Nothing is saved by the preview. Sold listings are not offered.
//   Uses GET /api/vehicles/mine and POST /api/vehicles/bulk-price.
//   Seller-facing, so English only like the other seller pages.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import { formatPrice } from '../utils/formatPrice';

const LABEL = (v) => [v.year, v.make, v.model].filter(Boolean).join(' ');

export default function BulkPrice() {
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState({});
  const [percent, setPercent] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/vehicles/mine', { params: { limit: 50 } });
      setItems((r.data.data || []).filter((v) => !['sold', 'removed'].includes(v.status)));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const ids = Object.keys(picked).filter((k) => picked[k]);

  function toggle(id) {
    setResult(null);
    setPicked((p) => ({ ...p, [id]: !p[id] }));
  }

  function toggleAll() {
    setResult(null);
    setPicked(ids.length === items.length ? {} : Object.fromEntries(items.map((v) => [v._id, true])));
  }

  async function send(dryRun) {
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/vehicles/bulk-price', { ids, percent: Number(percent), dryRun });
      setResult(r.data.data);
      if (!dryRun) { setPicked({}); await load(); }
    } catch (e) {
      setError(e.message || 'Could not change the prices.');
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  const pct = Number(percent);
  const validPercent = percent !== '' && Number.isFinite(pct) && pct !== 0 && Math.abs(pct) <= 50;
  const preview = result && result.dryRun;

  if (loaded && items.length === 0 && !error) return null;

  return (
    <section className="card mt-6 space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold text-graphite-900">Change prices in bulk</h2>
        <p className="mt-1 text-sm text-slate">Raise or lower the price of several listings by a percent (at most 50). Live listings stay online, and buyers who saved a car that gets cheaper are told.</p>
      </div>

      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <div className="max-h-64 overflow-y-auto rounded-md border border-line">
        <label className="flex items-center gap-3 border-b border-line px-3 py-2 text-sm font-semibold">
          <input type="checkbox" checked={items.length > 0 && ids.length === items.length} onChange={toggleAll} />
          Select all ({items.length})
        </label>
        {items.map((v) => (
          <label key={v._id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <input type="checkbox" checked={!!picked[v._id]} onChange={() => toggle(v._id)} />
            <span className="flex-1">{LABEL(v)} <span className="text-slate">({v.status})</span></span>
            <span className="font-semibold">{formatPrice(v.priceAmount, v.priceCurrency)}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="bulkpct">Change by percent</label>
          <input id="bulkpct" type="number" step="0.5" min="-50" max="50" className="field w-40" placeholder="e.g. -5"
            value={percent} onChange={(e) => { setPercent(e.target.value); setResult(null); }} />
        </div>
        <button type="button" className="btn btn-outline" disabled={busy || ids.length === 0 || !validPercent} onClick={() => send(true)}>
          {busy ? 'Working…' : 'Preview'}
        </button>
        <button type="button" className="btn btn-primary" disabled={busy || !preview || result.changed === 0} onClick={() => send(false)}>
          Apply to {preview ? result.changed : 0} listing{preview && result.changed === 1 ? '' : 's'}
        </button>
      </div>
      <p className="field-hint">Run Preview first. Nothing is saved until you press Apply.</p>

      {result && (
        <div aria-live="polite">
          <p className={`notice ${result.failed ? 'notice-warn' : 'notice-success'}`}>
            {preview
              ? `Preview: ${result.changed} price${result.changed === 1 ? '' : 's'} would change.`
              : `${result.changed} price${result.changed === 1 ? '' : 's'} changed.`}
            {result.failed > 0 && ` ${result.failed} skipped.`}
          </p>
          <ul className="mt-3 space-y-1 text-sm">
            {result.results.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <span>{r.label || r.id}</span>
                {r.ok
                  ? <span>{formatPrice(r.from, r.currency)} → <strong>{formatPrice(r.to, r.currency)}</strong></span>
                  : <span className="text-danger">{r.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/BulkPrice.jsx
// PROJECT: Rotavo Motors
// =============================================================