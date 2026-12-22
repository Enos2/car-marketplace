// =============================================================
// FILE: frontend/src/components/AddToCalendarButton.jsx
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   "Add to calendar" for a confirmed viewing: downloads an .ics file that
//   Google Calendar, Apple Calendar and Outlook open. Shown only for confirmed
//   or rescheduled bookings (the server refuses the others). All text comes
//   from t().
// =============================================================

import { useState } from 'react';
import { downloadViewingCalendar } from '../services/downloads';
import useI18n from '../i18n/useI18n';

const CALENDAR_STATUSES = ['confirmed', 'rescheduled'];

export default function AddToCalendarButton({ viewing }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!viewing || !CALENDAR_STATUSES.includes(viewing.bookingStatus)) return null;

  async function download() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await downloadViewingCalendar(viewing._id, viewing.reference);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start sm:items-end">
      <button type="button" className="text-sm font-semibold text-brand-500 hover:text-brand-hover" onClick={download} disabled={busy}>
        {busy ? t('cal.working') : t('cal.add')}
      </button>
      {failed && <span className="mt-1 text-xs text-danger" role="alert">{t('cal.failed')}</span>}
    </span>
  );
}

// =============================================================
// END OF FILE: frontend/src/components/AddToCalendarButton.jsx
// PROJECT: Rotavo Motors
// =============================================================