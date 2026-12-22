// =============================================================
// FILE: frontend/src/services/downloads.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   File downloads that need the signed-in session (so a plain link will not
//   do): the calendar entry for a viewing and the CSV of a person's own
//   security activity. Each call goes through the shared api client (cookies,
//   CSRF and session refresh are handled there), then hands the file to the
//   browser as a download.
// =============================================================

import api from './api';
import { safeFileName } from '../utils/fileName';

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadViewingCalendar(viewingId, reference) {
  const res = await api.get(`/viewings/${encodeURIComponent(viewingId)}/calendar.ics`, { responseType: 'blob' });
  saveBlob(res.data, safeFileName(`rotavo-viewing-${reference || viewingId}`, 'ics'));
}

export async function downloadActivityCsv() {
  const res = await api.get('/auth/activity.csv', { responseType: 'blob' });
  saveBlob(res.data, safeFileName(`rotavo-security-activity-${new Date().toISOString().slice(0, 10)}`, 'csv'));
}

// =============================================================
// END OF FILE: frontend/src/services/downloads.js
// PROJECT: Rotavo Motors
// =============================================================