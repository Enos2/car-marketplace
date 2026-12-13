// =============================================================
// FILE: frontend/src/components/OfflineBanner.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A slim notice at the bottom of the screen while the phone or computer
//   has no internet connection, so visitors understand why pages and forms
//   fail. It disappears by itself when the connection returns. It reads the
//   browser's own online/offline events only; nothing is sent anywhere.
// =============================================================

import { useSyncExternalStore } from 'react';
import useI18n from '../i18n/useI18n';

function subscribe(callback) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

const isOffline = () => navigator.onLine === false;

export default function OfflineBanner() {
  const { t } = useI18n();
  const offline = useSyncExternalStore(subscribe, isOffline, () => false);
  if (!offline) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-3" role="status" aria-live="polite">
      <div className="notice notice-warn mx-auto max-w-2xl shadow-lg">
        <p className="font-semibold">{t('offline.title')}</p>
        <p className="mt-1 text-sm">{t('offline.text')}</p>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/OfflineBanner.jsx
// PROJECT: Rotavo Motors
// =============================================================