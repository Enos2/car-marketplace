/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/components/OfferPanel.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The "Make an offer" box on a vehicle page. Signed-out visitors are
//   asked to sign in; sellers do not see it on their own car. A buyer
//   with an open offer sees its status (and can withdraw, or accept a
//   counter offer) instead of the form. Offers must be between 50% and
//   100% of the asking price and expire after 72 hours; the server checks
//   all of this again. Uses /api/offers.
// =============================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { offerApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatPrice } from '../utils/formatPrice';
import OfferStatus from './OfferStatus';
import { toMinor, timeLeftT } from '../utils/offerFormat';
import useI18n from '../i18n/useI18n';

export default function OfferPanel({ vehicle }) {
  const { user, security } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const vehicleId = vehicle && vehicle._id;
  const isOwner = user && vehicle && vehicle.seller && String(vehicle.seller._id || vehicle.seller) === String(user._id);

  useEffect(() => {
    if (!user || !vehicleId) return undefined;
    let cancelled = false;
    setLoading(true);
    offerApi
      .forVehicle(vehicleId)
      .then((r) => { if (!cancelled) setOffer(r.data); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user, vehicleId]);

  if (!vehicle || vehicle.status !== 'published' || isOwner) return null;

  if (!user) {
    return (
      <p className="mt-3 text-center text-xs text-zinc-500">
        <Link to="/signin" state={{ from: `/vehicles/${vehicleId}` }} className="font-semibold text-brand-500">{t('signin.title')}</Link> {t('offer.signInLead')}
      </p>
    );
  }

  const isOpenOffer = offer && (offer.status === 'pending' || offer.status === 'countered');
  const emailVerified = !security || security.emailVerified !== false;

  async function submit(e) {
    e.preventDefault();
    setMsg(null);
    const minor = toMinor(amount);
    if (!minor) return setMsg({ kind: 'error', text: t('offer.errWhole') });
    if (minor * 2 < vehicle.priceAmount) return setMsg({ kind: 'error', text: t('offer.errMin') });
    if (minor > vehicle.priceAmount) return setMsg({ kind: 'error', text: t('offer.errMax') });
    setBusy(true);
    try {
      const r = await offerApi.create(vehicleId, { amount: minor, message: message.trim() });
      setOffer(r.data);
      setAmount('');
      setMessage('');
      setMsg({ kind: 'success', text: t('offer.sent') });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function act(action) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await offerApi.respond(offer._id, { action });
      setOffer(r.data);
      setMsg({ kind: 'success', text: action === 'accept' ? t('offer.accepted') : t('offer.withdrawn') });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-zinc-200 p-4">
      {loading && <div className="skeleton h-10 w-full" role="status" aria-label={t('offer.loading')} />}

      {!loading && isOpenOffer && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{t('offer.yours')}</p>
          <p className="mt-1 text-lg font-extrabold text-zinc-900">{formatPrice(offer.amount, offer.currency)}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <OfferStatus status={offer.status} /> {timeLeftT(t, offer.expiresAt)}
          </p>
          {offer.status === 'countered' && (
            <div className="notice notice-info mt-3">
              {t('offer.counteredAt')} <strong>{formatPrice(offer.counterAmount, offer.currency)}</strong>.
              {offer.counterMessage ? ` “${offer.counterMessage}”` : ''}
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn btn-primary !py-2" disabled={busy} onClick={() => act('accept')}>{t('offer.acceptCounter')}</button>
              </div>
            </div>
          )}
          <button type="button" className="mt-3 text-xs font-semibold text-brand-500 underline" disabled={busy} onClick={() => act('withdraw')}>
            {t('offer.withdraw')}
          </button>
        </div>
      )}

      {!loading && !isOpenOffer && !open && (
        <>
          {offer && offer.status === 'accepted' && (
            <p className="notice notice-success mb-3">{t('offer.lastAccepted', { amount: formatPrice(offer.agreedAmount, offer.currency) })}</p>
          )}
          <button type="button" className="btn btn-outline w-full" onClick={() => setOpen(true)}>{t('offer.make')}</button>
        </>
      )}

      {!loading && !isOpenOffer && open && (
        <form onSubmit={submit} noValidate>
          <label className="label" htmlFor="offer-amount">{t('offer.amountLabel', { currency: vehicle.priceCurrency || 'KES' })}</label>
          <input
            id="offer-amount"
            className="field"
            inputMode="numeric"
            autoComplete="off"
            placeholder={String(Math.round(vehicle.priceAmount / 100 * 0.9))}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <p className="mt-1 text-xs text-zinc-500">
            {t('offer.asking', { price: formatPrice(vehicle.priceAmount, vehicle.priceCurrency) })}
          </p>
          <label className="label mt-3" htmlFor="offer-message">{t('offer.messageLabel')}</label>
          <textarea id="offer-message" className="field" rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
          {!emailVerified && <p className="notice notice-warn mt-3">{t('offer.verifyFirst')}</p>}
          <div className="mt-3 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t('offer.sending') : t('offer.send')}</button>
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>{t('common.cancel')}</button>
          </div>
          <p className="mt-2 text-xs text-zinc-500">{t('offer.warning')}</p>
        </form>
      )}

      {msg && <p className={`notice notice-${msg.kind} mt-3`} role={msg.kind === 'error' ? 'alert' : 'status'}>{msg.text}</p>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/OfferPanel.jsx
// PROJECT: Rotavo Motors
// =============================================================
