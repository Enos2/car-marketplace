// =============================================================
// FILE: frontend/src/components/VehicleCard.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Showroom-style vehicle card used on Home, Browse, Favourites
//   and anywhere a vehicle is listed.
//
//   - Photo leads: one consistent 4:3 crop, lazy loaded, with a
//     designed fallback tile when a listing has no photo yet.
//   - Badges only appear when they mean something:
//       Promoted        paid-for position at the top of search (labelled so
//                       buyers can tell it from an ordinary result)
//       Featured        admin-curated listing
//       New / Used      vehicle condition
//       Price drop      shown for 14 days after the seller lowered the price
//                       (priceDroppedAt / priceDropPercent, set by the server)
//       Verified seller seller verificationStatus === 'verified'
//                       (set by an administrator, never by the seller)
//   - Price is the strongest text on the card (display font).
//   - A Compare checkbox adds the car to the comparison list (max 4).
//   - One quiet text link and one outlined button, so the card
//     never shows two competing primary actions.
//   - All text comes from t() (English / Kiswahili); fuel, gearbox and
//     condition values are translated for display only.
// =============================================================

import { Link } from 'react-router-dom';
import { formatPrice } from '../utils/formatPrice';
import useCompare from '../hooks/useCompare';
import useI18n from '../i18n/useI18n';
import { enumLabel } from '../i18n/labels';

const DROP_DAYS = 14;

function recentDrop(vehicle) {
  if (!vehicle.priceDroppedAt || !(vehicle.priceDropPercent > 0)) return null;
  const age = Date.now() - new Date(vehicle.priceDroppedAt).getTime();
  if (!(age >= 0) || age > DROP_DAYS * 24 * 60 * 60 * 1000) return null;
  return Math.round(vehicle.priceDropPercent);
}

export default function VehicleCard({ vehicle }) {
  const { t } = useI18n();
  const images = vehicle.images || [];
  const primary = images.find((img) => img.isPrimary) || images[0] || null;
  const photoCount = images.length;

  const title = `${vehicle.year} ${vehicle.make} ${vehicle.model}${vehicle.trim ? ` ${vehicle.trim}` : ''}`;
  const compare = useCompare();
  const comparing = compare.has(String(vehicle._id));
  const isNew = vehicle.condition === 'new';
  const verifiedSeller = vehicle.seller?.verificationStatus === 'verified';
  const drop = recentDrop(vehicle);
  const place = [vehicle.location?.city, vehicle.location?.county].filter(Boolean).join(', ');

  return (
    <article className="group card overflow-hidden transition-shadow duration-200 hover:shadow-[0_14px_34px_-16px_rgba(21,25,31,0.35)]">
      {/* ---------- Photo ---------- */}
      <Link to={`/vehicles/${vehicle._id}`} className="block" aria-label={t('card.viewAria', { title })}>
        <div className="relative aspect-[4/3] bg-ivory-200 overflow-hidden">
          {primary ? (
            <img
              src={primary.url}
              alt={title}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-graphite-900 px-6 text-center">
              <span className="font-display text-2xl font-bold text-white tracking-tight">
                {vehicle.make}
              </span>
              <span className="text-sm text-zinc-400 mt-1">{vehicle.model}</span>
              <span className="mt-4 text-[10px] uppercase tracking-[0.2em] text-champagne">
                {t('card.photosSoon')}
              </span>
            </div>
          )}

          <div className="absolute top-3 left-3 flex gap-1.5">
            {vehicle.promoted && <span className="badge badge-promoted">{t('card.promoted')}</span>}
            {vehicle.featured && <span className="badge badge-featured">{t('card.featured')}</span>}
            <span className={`badge ${isNew ? 'badge-new' : 'badge-used'}`}>
              {isNew ? t('cond.new') : t('cond.used')}
            </span>
          </div>

          {photoCount > 1 && (
            <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-md bg-graphite-950/75 text-white text-xs px-2 py-1">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="6" width="18" height="14" rx="2" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
              {photoCount}
            </span>
          )}
        </div>
      </Link>

      {/* ---------- Body ---------- */}
      <div className="p-5">
        <Link to={`/vehicles/${vehicle._id}`}>
          <h3 className="text-base font-bold text-graphite-900 truncate">{title}</h3>
        </Link>

        <p className="mt-2 font-display text-[1.35rem] font-bold text-graphite-900 tracking-tight">
          {formatPrice(vehicle.priceAmount, vehicle.priceCurrency)}
        </p>
        {drop !== null && (
          <p className="mt-1 text-xs font-semibold text-emerald-700">
            {t('card.priceDropped', { percent: drop })}
          </p>
        )}
        {vehicle.negotiable && <p className="mt-0.5 text-xs text-slate">{t('card.negotiable')}</p>}

        <ul className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-graphite-600 border-t border-ivory-200 pt-3">
          <SpecItem
            icon="mileage"
            text={
              vehicle.mileage !== undefined && vehicle.mileage !== null
                ? `${Number(vehicle.mileage).toLocaleString('en-KE')} ${vehicle.mileageUnit || 'km'}`
                : '—'
            }
          />
          <SpecItem icon="fuel" text={enumLabel(t, 'fuel', vehicle.fuelType)} />
          <SpecItem icon="gear" text={enumLabel(t, 'trans', vehicle.transmission)} />
        </ul>

        <div className="mt-4 min-w-0">
          <p className="text-sm font-medium text-graphite-800 truncate flex items-center gap-2">
            <span className="truncate">{vehicle.seller?.name || t('card.seller')}</span>
            {verifiedSeller && <span className="badge badge-verified shrink-0">{t('card.verifiedSeller')}</span>}
          </p>
          {place && <p className="text-xs text-slate truncate mt-0.5">{place}</p>}
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-graphite-600">
          <input
            type="checkbox"
            checked={comparing}
            onChange={() => compare.toggle(String(vehicle._id))}
            disabled={!comparing && compare.ids.length >= compare.max}
            className="h-4 w-4 accent-[var(--color-brand-500)]"
          />
          {t('card.compare')}
        </label>

        <div className="mt-5 flex items-center justify-between gap-3">
          <Link
            to={`/vehicles/${vehicle._id}`}
            className="text-sm font-semibold text-brand-500 hover:text-brand-700"
          >
            {t('card.viewDetails')}
          </Link>
          <Link to={`/vehicles/${vehicle._id}/book`} className="btn btn-outline !py-2 !px-4">
            {t('card.bookViewing')}
          </Link>
        </div>
      </div>
    </article>
  );
}

/** Same footprint as VehicleCard, shown while listings load. */
export function VehicleCardSkeleton() {
  return (
    <div className="card overflow-hidden" aria-hidden="true">
      <div className="skeleton aspect-[4/3] !rounded-none" />
      <div className="p-5 space-y-3">
        <div className="skeleton h-4 w-3/4" />
        <div className="skeleton h-6 w-1/2" />
        <div className="skeleton h-3 w-full" />
        <div className="skeleton h-9 w-full" />
      </div>
    </div>
  );
}

function SpecItem({ icon, text }) {
  const iconPath = {
    mileage: (
      <>
        <path d="M12 21s-7-5.686-7-11a7 7 0 1 1 14 0c0 5.314-7 11-7 11Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    fuel: (
      <>
        <path d="M3 22V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
        <path d="M3 10h12" />
        <path d="M15 10h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0 2-2v-6l-3-3" />
      </>
    ),
    gear: (
      <>
        <circle cx="12" cy="12" r="2.5" />
        <path d="M12 2v6" />
        <path d="M12 16v6" />
        <path d="m4.9 4.9 4.2 4.2" />
        <path d="m14.9 14.9 4.2 4.2" />
        <path d="m4.9 19.1 4.2-4.2" />
        <path d="m14.9 9.1 4.2-4.2" />
      </>
    ),
  }[icon];

  return (
    <li className="flex items-center gap-1.5">
      <svg
        className="w-4 h-4 text-champagne-dark"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {iconPath}
      </svg>
      <span className="truncate">{text}</span>
    </li>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/VehicleCard.jsx
// PROJECT: Rotavo Motors
// =============================================================