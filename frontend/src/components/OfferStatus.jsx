// =============================================================
// FILE: frontend/src/components/OfferStatus.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Status badge for a price offer. Used by OfferPanel, MyOffers and
//   SellerOffers. The number helpers live in utils/offerFormat.js.
// =============================================================

const LABELS = {
  pending: ['Waiting for reply', 'bg-amber-50 text-amber-800'],
  countered: ['Counter offer', 'bg-sky-50 text-sky-800'],
  accepted: ['Accepted', 'bg-emerald-50 text-emerald-800'],
  declined: ['Declined', 'bg-zinc-100 text-zinc-700'],
  withdrawn: ['Withdrawn', 'bg-zinc-100 text-zinc-700'],
  expired: ['Expired', 'bg-zinc-100 text-zinc-700'],
};

export default function OfferStatus({ status }) {
  const [text, cls] = LABELS[status] || [status, 'bg-zinc-100 text-zinc-700'];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>;
}

// =============================================================
// END OF FILE: frontend/src/components/OfferStatus.jsx
// PROJECT: Rotavo Motors
// =============================================================
