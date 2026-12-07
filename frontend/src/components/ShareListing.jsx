// =============================================================
// FILE: frontend/src/components/ShareListing.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Share this car" row for a vehicle page: WhatsApp (the way most people
//   in Kenya pass a car on to family or a friend), the phone's own share
//   sheet when the browser has one, and Copy link. Only the page address
//   and the car's name are shared: no seller details. Copying can be blocked
//   by the browser, so a failure shows a message instead of breaking.
// =============================================================

import { useState } from 'react';
import useI18n from '../i18n/useI18n';
import { shareUrl } from '../utils/shareLinks';

export default function ShareListing({ vehicle }) {
  const { t } = useI18n();
  const [note, setNote] = useState(null);
  if (!vehicle || vehicle.status !== 'published') return null;

  const title = `${vehicle.year} ${vehicle.make} ${vehicle.model}`;
  const url = shareUrl(vehicle._id, window.location.origin);
  const text = t('share.text', { car: title });
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote(t('share.copied'));
    } catch {
      setNote(t('share.copyFailed'));
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title, text, url });
    } catch {
      /* the person closed the share sheet: nothing to do */
    }
  }

  return (
    <div className="mt-4 border-t border-zinc-200 pt-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{t('share.title')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-outline !py-2 !px-4 text-sm"
        >
          {t('contact.whatsapp')}
        </a>
        {canNativeShare && (
          <button type="button" className="btn btn-outline !py-2 !px-4 text-sm" onClick={nativeShare}>{t('share.more')}</button>
        )}
        <button type="button" className="btn btn-outline !py-2 !px-4 text-sm" onClick={copy}>{t('share.copy')}</button>
      </div>
      {note && <p className="mt-2 text-xs text-zinc-500" role="status">{note}</p>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/ShareListing.jsx
// PROJECT: Rotavo Motors
// =============================================================
