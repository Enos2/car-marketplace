// =============================================================
// FILE: frontend/src/components/TargetPriceControl.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Under a saved car: what the price did since it was saved, and a small
//   form "tell me when it reaches ... ". The buyer types whole shillings
//   or dollars; the server is given minor units. One alert per car; setting
//   it again starts a fresh watch. All text comes from t().
// =============================================================

import { useState } from 'react';
import { favoriteApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import { parseTargetInput, describeSince } from '../utils/targetPrice';
import useI18n from '../i18n/useI18n';

export default function TargetPriceControl({ vehicle }) {
  const { t } = useI18n();
  const [target, setTarget] = useState(vehicle.myTarget || null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const since = describeSince(vehicle.sinceSaved);
  const currency = vehicle.priceCurrency || 'KES';

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const minor = parseTargetInput(text);
    if (minor === null) { setError(t('tp.errNumber')); return; }
    if (minor >= vehicle.priceAmount) { setError(t('tp.errHigh')); return; }
    setBusy(true);
    try {
      const out = await favoriteApi.setTarget(vehicle._id, minor);
      setTarget(out.data);
      setText('');
    } catch (err) {
      setError(err.message || t('tp.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await favoriteApi.clearTarget(vehicle._id);
      setTarget(null);
    } catch (err) {
      setError(err.message || t('tp.errGeneric'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 rounded-lg border border-zinc-200 bg-white p-3 text-sm">
      {since && (
        <p className={since.kind === 'down' ? 'font-semibold text-success' : 'text-zinc-600'}>
          {since.kind === 'down' && t('tp.down', { pct: since.pct })}
          {since.kind === 'up' && t('tp.up', { pct: since.pct })}
          {since.kind === 'same' && t('tp.same')}
        </p>
      )}

      {target ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-zinc-700">
            {target.reachedAt
              ? t('tp.reached', { price: formatPrice(target.amount, target.currency) })
              : t('tp.watching', { price: formatPrice(target.amount, target.currency) })}
          </p>
          <button type="button" className="text-xs font-semibold text-brand-500 hover:text-brand-hover" onClick={remove} disabled={busy}>
            {t('tp.remove')}
          </button>
        </div>
      ) : (
        <form onSubmit={save} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-zinc-600" htmlFor={`target-${vehicle._id}`}>
            {t('tp.label', { currency })}
            <input
              id={`target-${vehicle._id}`}
              inputMode="numeric"
              autoComplete="off"
              className="field mt-1 w-44"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('tp.placeholder')}
            />
          </label>
          <button type="submit" className="btn btn-dark" disabled={busy || !text}>
            {busy ? t('tp.saving') : t('tp.set')}
          </button>
        </form>
      )}

      {error && <p className="mt-2 text-xs text-danger" role="alert">{error}</p>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/TargetPriceControl.jsx
// PROJECT: Rotavo Motors
// =============================================================