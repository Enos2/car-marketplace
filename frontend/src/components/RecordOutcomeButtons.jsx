// =============================================================
// FILE: frontend/src/components/RecordOutcomeButtons.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   After the visit time has passed, the seller records what happened:
//   "Visit done" (the buyer can then rate the seller) or "Buyer did not come".
//   Shown only for confirmed or rescheduled viewings that have started. The
//   server checks everything again and the outcome is final. All text comes
//   from t().
// =============================================================

import { useState } from 'react';
import api from '../services/api';
import useI18n from '../i18n/useI18n';
import { canRecordOutcome } from '../utils/viewingStart';

export default function RecordOutcomeButtons({ viewing, onRecorded }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!canRecordOutcome(viewing)) return null;

  async function record(outcome) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await api.post(`/sellers/me/viewings/${viewing._id}/outcome`, { outcome });
      if (onRecorded) onRecorded(viewing._id, outcome);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start sm:items-end gap-1">
      <span className="inline-flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline" onClick={() => record('completed')} disabled={busy}>
          {busy ? t('vo.working') : t('vo.done')}
        </button>
        <button type="button" className="btn btn-outline" onClick={() => record('no-show')} disabled={busy}>
          {t('vo.noShow')}
        </button>
      </span>
      <span className="text-xs text-zinc-500">{t('vo.hint')}</span>
      {failed && <span className="text-xs text-danger" role="alert">{t('vo.failed')}</span>}
    </span>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/RecordOutcomeButtons.jsx
// PROJECT: Rotavo Motors
// =============================================================