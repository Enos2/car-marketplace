// =============================================================
// FILE: frontend/src/components/ServerWakingBanner.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A slim notice at the top of the screen that appears only while a
//   request has been waiting more than a few seconds (see
//   services/slowTracker.js) and disappears by itself. It explains the
//   wait on the free hosting plan, so visitors do not think the site is
//   broken and leave.
// =============================================================

import { useSyncExternalStore } from 'react';
import { slowTracker } from '../services/slowTracker';
import useI18n from '../i18n/useI18n';

export default function ServerWakingBanner() {
  const { t } = useI18n();
  const slow = useSyncExternalStore(slowTracker.subscribe, slowTracker.isSlow, () => false);
  if (!slow) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 px-4 pt-3" role="status" aria-live="polite">
      <div className="notice notice-info mx-auto max-w-2xl shadow-lg">
        <p className="font-semibold">{t('wake.title')}</p>
        <p className="mt-1 text-sm">{t('wake.text')}</p>
      </div>
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/ServerWakingBanner.jsx
// PROJECT: Rotavo Motors
// =============================================================