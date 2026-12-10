/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/MyOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Buyer's list of price offers at /offers: status, the seller's
//   counter offer if there is one, and buttons to accept a counter or
//   withdraw an open offer. Uses GET /api/offers/mine and
//   POST /api/offers/:id/respond.
// =============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { offerApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import OfferStatus from '../components/OfferStatus';
import { timeLeft } from '../utils/offerFormat';
import useI18n from '../i18n/useI18n';

export default function MyOffers() {
  const { t } = useI18n();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await offerApi.mine({ limit: 50 });
      setItems(r.data || []);
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function act(id, action) {
    setBusyId(id);
    setMsg(null);
    try {
      const r = await offerApi.respond(id, { action });
      setItems((list) => list.map((o) => (o._id === id ? { ...o, ...r.data, vehicle: o.vehicle } : o)));
      setMsg({ kind: 'success', text: action === 'accept' ? t('mo.agreed') : t('mo.withdrawn') });
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
      load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <p className="eyebrow eyebrow-dark">{t('mo.eyebrow')}</p>
      <h1 className="mt-1 text-3xl font-extrabold text-graphite-900">{t('mo.title')}</h1>
      <p className="mt-2 text-sm text-slate">{t('mo.sub')}</p>

      {msg && <p className={`notice notice-${msg.kind} mt-6`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
      {loading && <div className="skeleton mt-8 h-40 w-full" role="status" aria-label={t('mo.loading')} />}
      {!loading && items.length === 0 && (
        <div className="card mt-8 p-10 text-center text-sm text-slate">
          {t('mo.none')} <Link to="/vehicles" className="font-semibold text-brand-500">{t('mo.browse')}</Link>
        </div>
      )}

      <ul className="mt-8 space-y-4">
        {items.map((o) => {
          const v = o.vehicle || {};
          const open = o.status === 'pending' || o.status === 'countered';
          return (
            <li key={o._id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/vehicles/${v._id}`} className="text-base font-bold text-graphite-900 hover:underline">
                    {[v.year, v.make, v.model].filter(Boolean).join(' ') || t('mo.listing')}
                  </Link>
                  <p className="mt-1 text-xs text-slate">
                    {t('mo.sellerWord')}: {o.seller && o.seller.name ? o.seller.name : t('mo.sellerWord')} · {t('mo.asking', { price: formatPrice(o.listPrice, o.currency) })}
                  </p>
                </div>
                <OfferStatus status={o.status} />
              </div>
              <p className="mt-3 text-sm text-graphite-900">
                {t('mo.yourOffer')} <strong>{formatPrice(o.amount, o.currency)}</strong>
                {open && <span className="ml-2 text-xs text-slate">{timeLeft(o.expiresAt)}</span>}
              </p>
              {o.status === 'countered' && (
                <p className="notice notice-info mt-3">
                  {t('mo.counter')} <strong>{formatPrice(o.counterAmount, o.currency)}</strong>
                  {o.counterMessage ? ` — “${o.counterMessage}”` : ''}
                </p>
              )}
              {o.status === 'accepted' && (
                <p className="notice notice-success mt-3">
                  {t('mo.agreedAt')} <strong>{formatPrice(o.agreedAmount, o.currency)}</strong>. <Link to="/messages" className="font-semibold underline">{t('mo.messageSeller')}</Link> {t('mo.toArrange')}
                </p>
              )}
              {open && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {o.status === 'countered' && (
                    <button type="button" className="btn btn-primary !py-2" disabled={busyId === o._id} onClick={() => act(o._id, 'accept')}>
                      {t('mo.accept')}
                    </button>
                  )}
                  <button type="button" className="btn btn-outline !py-2" disabled={busyId === o._id} onClick={() => act(o._id, 'withdraw')}>
                    {t('mo.withdraw')}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/MyOffers.jsx
// PROJECT: Rotavo Motors
// =============================================================