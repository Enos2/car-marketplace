// =============================================================
// FILE: frontend/src/components/SellerAwayNotice.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Small notice on a listing page: "Away until <date>. Replies may be
//   slower." shown when the seller has set away mode. It reads the public
//   seller profile (GET /api/sellers/:id). If that fails, or the seller is
//   not away, it shows nothing; the listing page never depends on it.
// =============================================================

import { useEffect, useState } from 'react';
import { sellerApi } from '../services/api';
import useI18n from '../i18n/useI18n';

export default function SellerAwayNotice({ sellerId }) {
  const { t, lang } = useI18n();
  const [away, setAway] = useState(null);

  useEffect(() => {
    let cancelled = false;
    if (!sellerId) return undefined;
    sellerApi
      .get(sellerId)
      .then((r) => { if (!cancelled) setAway((r.data && r.data.away) || null); })
      .catch(() => { if (!cancelled) setAway(null); });
    return () => { cancelled = true; };
  }, [sellerId]);

  if (!away) return null;
  const date = new Date(`${away.untilDate}T12:00:00Z`).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  return (
    <p className="notice notice-warn mt-4" role="status">
      {t('sf.away', { date })}{away.note ? ` ${away.note}` : ''}
    </p>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/SellerAwayNotice.jsx
// PROJECT: Rotavo Motors
// =============================================================