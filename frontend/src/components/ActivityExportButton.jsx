// =============================================================
// FILE: frontend/src/components/ActivityExportButton.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Download as CSV" on the Recent activity card of the account security
//   page: the person's own recent security events as a spreadsheet file.
//   All text comes from t().
// =============================================================

import { useState } from 'react';
import { downloadActivityCsv } from '../services/downloads';
import useI18n from '../i18n/useI18n';

export default function ActivityExportButton() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await downloadActivityCsv();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end">
      <button type="button" className="btn btn-outline !py-2" onClick={download} disabled={busy}>
        {busy ? t('ax.working') : t('ax.button')}
      </button>
      {failed && <span className="mt-1 text-xs text-danger" role="alert">{t('ax.failed')}</span>}
    </div>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/ActivityExportButton.jsx
// PROJECT: Rotavo Motors
// =============================================================