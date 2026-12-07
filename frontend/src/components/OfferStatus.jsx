// =============================================================
// FILE: frontend/src/components/OfferStatus.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Status badge for a price offer. Used by OfferPanel, MyOffers and
//   SellerOffers. The number helpers live in utils/offerFormat.js.
// =============================================================

import useI18n from '../i18n/useI18n';

const LABELS = {
  pending: ['offer.status.pending', 'bg-amber-50 text-amber-800'],
  countered: ['offer.status.countered', 'bg-sky-50 text-sky-800'],
  accepted: ['offer.status.accepted', 'bg-emerald-50 text-emerald-800'],
  declined: ['offer.status.declined', 'bg-zinc-100 text-zinc-700'],
  withdrawn: ['offer.status.withdrawn', 'bg-zinc-100 text-zinc-700'],
  expired: ['offer.status.expired', 'bg-zinc-100 text-zinc-700'],
};

export default function OfferStatus({ status }) {
  const { t } = useI18n();
  const [key, cls] = LABELS[status] || [null, 'bg-zinc-100 text-zinc-700'];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${cls}`}>{key ? t(key) : status}</span>;
}

// =============================================================
// END OF FILE: frontend/src/components/OfferStatus.jsx
// PROJECT: Rotavo Motors
// =============================================================
