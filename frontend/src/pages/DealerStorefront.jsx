// =============================================================
// FILE: frontend/src/pages/DealerStorefront.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Public seller page at /dealers/:slug, or /sellers/:id for sellers
//   who have not chosen an address (used by the "rate this seller"
//   link on completed viewings). Shows the seller's name,
//   verified badge, average rating, location, about text, public
//   contact details (only if the seller chose to show them), an "Away until
//   ..." notice when the seller set one, a "Usually
//   replies within ..." line when the seller has earned one, and their
//   published listings. Uses GET /api/sellers/by-slug/:slug and
//   GET /api/sellers/:id/vehicles (or GET /api/sellers/:id), then the reviews block
//   (components/SellerReviews.jsx) where buyers can write reviews.
// =============================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { sellerApi } from '../services/api';
import VehicleCard from '../components/VehicleCard';
import Pagination from '../components/Pagination';
import SellerReviews from '../components/SellerReviews';
import useI18n from '../i18n/useI18n';

export default function DealerStorefront() {
  const { t, lang } = useI18n();
  const { slug, id } = useParams();
  const [seller, setSeller] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (id ? sellerApi.get(id) : sellerApi.bySlug(slug))
      .then((r) => { if (!cancelled) setSeller(r.data); })
      .catch((e) => { if (!cancelled) setError(e.status === 404 ? t('sf.notFound') : e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug, id, t]);

  useEffect(() => {
    if (!seller) return undefined;
    let cancelled = false;
    sellerApi
      .vehicles(seller.id, { page, limit: 12 })
      .then((r) => {
        if (cancelled) return;
        setVehicles(r.data || []);
        setPages((r.pagination && r.pagination.pages) || 1);
      })
      .catch(() => { if (!cancelled) setVehicles([]); });
    return () => { cancelled = true; };
  }, [seller, page]);

  if (loading) return <div className="mx-auto max-w-6xl px-6 py-12"><div className="skeleton h-32 w-full" role="status" aria-label={t('sf.loading')} /></div>;
  if (error || !seller) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <p className="notice notice-error">{error || t('sf.notFound2')}</p>
        <Link to="/vehicles" className="btn btn-primary mt-6">{t('sf.browse')}</Link>
      </div>
    );
  }

  const place = [seller.location && seller.location.city, seller.location && seller.location.county].filter(Boolean).join(', ');
  const title = seller.businessName || seller.name;

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <header className="card p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold text-graphite-900">{title}</h1>
          {seller.verificationStatus === 'verified' && (
            <span className="badge badge-featured">{t('sf.verified')}</span>
          )}
        </div>
        <p className="mt-1 text-sm text-slate">
          {seller.sellerType === 'dealer' ? t('sf.dealer') : t('sf.private')}
          {place ? ` · ${place}` : ''}
        </p>
        {seller.rating && seller.rating.count > 0 && (
          <p className="mt-2 text-sm text-graphite-700">
            <span aria-hidden="true">★</span> {Number(seller.rating.average).toFixed(1)} ({seller.rating.count === 1 ? t('sf.review1') : t('sf.reviews', { n: seller.rating.count })})
          </p>
        )}
        {seller.responsiveness && (
          <p className="mt-2 text-sm font-semibold text-graphite-700"><span aria-hidden="true">⚡</span> {t(`sf.reply.${seller.responsiveness.key}`)}</p>
        )}
        {seller.away && (
          <p className="notice notice-warn mt-3" role="status">
            {t('sf.away', { date: new Date(`${seller.away.untilDate}T12:00:00Z`).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) })}
            {seller.away.note ? ` ${seller.away.note}` : ''}
          </p>
        )}
        {seller.about && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-graphite-700">{seller.about}</p>}
        {(seller.publicPhone || seller.publicEmail) && (
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {seller.publicPhone && <li><a className="text-brand-500 font-semibold" href={`tel:${seller.publicPhone.replace(/\s+/g, '')}`}>{seller.publicPhone}</a></li>}
            {seller.publicEmail && <li><a className="text-brand-500 font-semibold" href={`mailto:${seller.publicEmail}`}>{seller.publicEmail}</a></li>}
          </ul>
        )}
      </header>

      <h2 className="mt-10 text-2xl font-extrabold text-graphite-900">{t('sf.forSale')}</h2>
      {vehicles.length === 0 ? (
        <p className="mt-4 text-sm text-slate">{t('sf.none')}</p>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((v) => <VehicleCard key={v._id} vehicle={v} />)}
        </div>
      )}
      {pages > 1 && <div className="mt-8"><Pagination page={page} pages={pages} onChange={setPage} /></div>}

      <SellerReviews sellerId={seller.id} />
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/pages/DealerStorefront.jsx
// PROJECT: Rotavo Motors
// =============================================================