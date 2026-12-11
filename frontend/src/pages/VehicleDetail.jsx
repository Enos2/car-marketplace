/* eslint-disable react-hooks/set-state-in-effect */
// =============================================================
// FILE: frontend/src/pages/VehicleDetail.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Full vehicle page. Light theme. Right column is a white
//   card with a shadow. Red primary CTA, black outline
//   secondary. Price in black. Also shows a price-versus-market
//   badge, a reserved/sold banner, a "Make an offer" box, the masked
//   VIN (the full one is only shown to the seller), similar vehicles and
//   a link to the finance calculator (/finance?vehicleId=...), a Price check
//   section (market range and price history, components/PriceCheck.jsx). Opening a car
//   adds it to this browser's "Recently viewed" list (utils/recentlyViewed.js).
//   The seller card shows an "Away until ..." notice when the seller set one.
//   The browser tab title is "<year make model> for sale in Kenya".
//   All text comes from t() (English / Kiswahili), except the offer box.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { vehicleApi } from '../services/api';
import { formatPrice } from '../utils/formatPrice';
import Reveal from '../components/Reveal';
import VehicleCard from '../components/VehicleCard';
import OfferPanel from '../components/OfferPanel';
import PriceCheck from '../components/PriceCheck';
import SellerContact from '../components/SellerContact';
import ShareListing from '../components/ShareListing';
import SellerAwayNotice from '../components/SellerAwayNotice';
import usePageTitle from '../hooks/usePageTitle';
import HistoryCard from '../components/HistoryCard';
import { recordViewed } from '../utils/recentlyViewed';
import useI18n from '../i18n/useI18n';
import { enumLabel } from '../i18n/labels';

export default function VehicleDetail() {
  const { id } = useParams();
  const { t } = useI18n();
  const [vehicle, setVehicle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeImage, setActiveImage] = useState(0);
  const [market, setMarket] = useState(null);
  const [similar, setSimilar] = useState([]);

  usePageTitle(vehicle ? t('detail.pageTitle', { name: `${vehicle.year} ${vehicle.make} ${vehicle.model}` }) : '');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    vehicleApi
      .get(id)
      .then((res) => {
        if (cancelled) return;
        setVehicle(res.data);
        setActiveImage(0);
        recordViewed(id);
      })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    // Extras are optional: a failure here must never break the page.
    vehicleApi.market(id).then((r) => { if (!cancelled) setMarket(r.data); }).catch(() => { if (!cancelled) setMarket(null); });
    vehicleApi.similar(id).then((r) => { if (!cancelled) setSimilar(r.data || []); }).catch(() => { if (!cancelled) setSimilar([]); });
    return () => { cancelled = true; };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm text-zinc-500">
        {t('detail.loading')}
      </div>
    );
  }

  if (error || !vehicle) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error || t('detail.notFound')}
        </div>
        <Link
          to="/vehicles"
          className="mt-6 inline-block text-sm font-semibold text-zinc-600 hover:text-zinc-900"
        >
          {t('detail.back')}
        </Link>
      </div>
    );
  }

  const images = vehicle.images || [];
  const primary = images[activeImage] || null;

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <Link
        to="/vehicles"
        className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 uppercase tracking-wider"
      >
        {t('detail.back')}
      </Link>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-10">
        {/* ---------- Left ---------- */}
        <div>
          <Reveal>
            <div className="aspect-4/3 rounded-2xl border border-zinc-200 bg-zinc-100 overflow-hidden">
              {primary ? (
                <img
                  src={primary.url}
                  alt={`${vehicle.year} ${vehicle.make} ${vehicle.model}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400">
                  <span className="text-3xl font-extrabold text-zinc-400">
                    {vehicle.make}
                  </span>
                  <span className="mt-1 text-sm text-zinc-500">
                    {vehicle.model}
                  </span>
                  <span className="mt-6 text-[10px] uppercase tracking-widest text-zinc-400">
                    {t('card.photosSoon')}
                  </span>
                </div>
              )}
            </div>
          </Reveal>

          {images.length > 1 && (
            <div className="mt-3 grid grid-cols-5 gap-2">
              {images.map((img, i) => (
                <button
                  key={img._id || i}
                  type="button"
                  onClick={() => setActiveImage(i)}
                  className={`aspect-square rounded-lg border-2 overflow-hidden transition-colors ${
                    i === activeImage
                      ? 'border-brand-500'
                      : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <img src={img.url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <section className="mt-12">
            <h2 className="text-2xl font-extrabold text-zinc-900">{t('detail.description')}</h2>
            <p className="mt-4 text-base text-zinc-700 whitespace-pre-line leading-relaxed">
              {vehicle.description || t('detail.noDescription')}
            </p>
          </section>

          {vehicle.features?.length > 0 && (
            <section className="mt-12">
              <h2 className="text-2xl font-extrabold text-zinc-900">{t('detail.features')}</h2>
              <ul className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm text-zinc-700">
                {vehicle.features.map((f, i) => (
                  <li
                    key={i}
                    className="border border-zinc-200 rounded-lg px-3 py-2 bg-white"
                  >
                    {f}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-12">
            <h2 className="text-2xl font-extrabold text-zinc-900">
              {t('detail.specs')}
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-y-5 gap-x-6 text-sm">
              <Spec label={t('filter.make')} value={vehicle.make} />
              <Spec label={t('detail.model')} value={vehicle.model} />
              {vehicle.trim && <Spec label={t('detail.trim')} value={vehicle.trim} />}
              {vehicle.vinMasked && <Spec label={t('detail.vin')} value={vehicle.vinMasked} />}
              <Spec label={t('detail.year')} value={vehicle.year} />
              <Spec
                label={t('detail.mileage')}
                value={`${vehicle.mileage?.toLocaleString('en-KE')} ${vehicle.mileageUnit}`}
              />
              <Spec label={t('filter.condition')} value={enumLabel(t, 'cond', vehicle.condition)} />
              <Spec label={t('home.bodyLabel')} value={enumLabel(t, 'body', vehicle.bodyType)} />
              <Spec label={t('filter.fuel')} value={enumLabel(t, 'fuel', vehicle.fuelType)} />
              <Spec label={t('filters.transmission')} value={enumLabel(t, 'trans', vehicle.transmission)} />
              <Spec
                label={t('detail.location')}
                value={[vehicle.location?.city, vehicle.location?.county]
                  .filter(Boolean)
                  .join(', ')}
              />
            </dl>
          </section>

          <HistoryCard history={vehicle.history} />

          <PriceCheck vehicle={vehicle} market={market} />
        </div>

        {/* ---------- Right: price + actions ---------- */}
        <aside className="lg:sticky lg:top-24 self-start">
          <Reveal delay={80}>
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-[0_8px_28px_-12px_rgba(0,0,0,0.15)]">
              <h1 className="text-2xl font-extrabold text-zinc-900 leading-tight">
                {vehicle.year} {vehicle.make} {vehicle.model}
                {vehicle.trim ? ` ${vehicle.trim}` : ''}
              </h1>
              <p className="mt-2 text-sm text-zinc-500">
                {vehicle.location?.city}
                {vehicle.location?.county ? `, ${vehicle.location.county}` : ''}
              </p>

              <p className="mt-6 text-3xl font-extrabold text-zinc-900 tracking-tight">
                {formatPrice(vehicle.priceAmount, vehicle.priceCurrency)}
              </p>
              {market && market.available && (
                <p
                  className={`mt-3 inline-block rounded px-2 py-1 text-xs font-semibold ${
                    market.verdict === 'below_market'
                      ? 'bg-emerald-50 text-emerald-800'
                      : market.verdict === 'above_market'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-zinc-100 text-zinc-700'
                  }`}
                  title={t('detail.basis', { count: market.comparables })}
                >
                  {market.verdict === 'below_market' && t('detail.below', { percent: Math.abs(market.diffPercent) })}
                  {market.verdict === 'above_market' && t('detail.above', { percent: market.diffPercent })}
                  {market.verdict === 'fair' && t('detail.fair')}
                </p>
              )}
              {vehicle.status !== 'sold' && (
                <p className="mt-2 text-sm">
                  <Link to={`/finance?vehicleId=${vehicle._id}`} className="font-semibold text-zinc-700 underline hover:text-zinc-900">
                    {t('detail.estimate')}
                  </Link>
                </p>
              )}
              {vehicle.negotiable && (
                <p className="mt-1 text-xs font-semibold text-brand-500 uppercase tracking-wider">
                  {t('card.negotiable')}
                </p>
              )}

              {(vehicle.status === 'reserved' || vehicle.status === 'sold') && (
                <p className="mt-4 rounded-lg bg-zinc-900 px-3 py-2 text-center text-sm font-semibold text-white" role="status">
                  {vehicle.status === 'sold' ? t('detail.sold') : t('detail.reserved')}
                </p>
              )}

              <div className={`mt-6 space-y-2 ${vehicle.status === 'sold' || vehicle.status === 'reserved' ? 'hidden' : ''}`}>
                <Link
                  to={`/vehicles/${vehicle._id}/book`}
                  className="block text-center rounded-full bg-brand-500 text-white py-3 text-sm font-semibold hover:bg-brand-hover transition-colors"
                >
                  {t('detail.book')}
                </Link>
                <Link
                  to={`/vehicles/${vehicle._id}/contact`}
                  className="block text-center rounded-full border-2 border-zinc-900 text-zinc-900 py-3 text-sm font-semibold hover:bg-zinc-900 hover:text-white transition-colors"
                >
                  {t('detail.contact')}
                </Link>
              </div>

              <SellerContact vehicle={vehicle} />

              <OfferPanel vehicle={vehicle} />

              {vehicle.seller && (
                <div className="mt-6 pt-6 border-t border-zinc-200">
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                    {t('card.seller')}
                  </p>
                  <p className="mt-2 text-base font-medium text-zinc-900">
                    {vehicle.seller.name}
                  </p>
                  {vehicle.seller.verificationStatus === 'verified' && (
                    <p className="mt-1 text-xs font-semibold text-emerald-700 uppercase tracking-wider">
                      ✓ {t('card.verifiedSeller')}
                    </p>
                  )}
                  <SellerAwayNotice sellerId={vehicle.seller._id || vehicle.seller.id} />
                </div>
              )}

              <ShareListing vehicle={vehicle} />

              {vehicle.status === 'published' && (
                <p className="mt-4 text-center text-xs">
                  <Link to={`/vehicles/${vehicle._id}/report`} className="font-semibold text-zinc-500 underline hover:text-zinc-900">
                    {t('detail.report')}
                  </Link>
                </p>
              )}
            </div>
          </Reveal>
        </aside>
      </div>

      {similar.length > 0 && (
        <section className="mt-16" aria-label={t('detail.similar')}>
          <h2 className="text-2xl font-extrabold text-zinc-900">{t('detail.similar')}</h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {similar.slice(0, 3).map((v) => (
              <VehicleCard key={v._id} vehicle={v} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Spec({ label, value }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
        {label}
      </dt>
      <dd className="text-zinc-900 mt-1 text-base">{value || '—'}</dd>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/VehicleDetail.jsx
// PROJECT: Rotavo Motors
// =============================================================