// =============================================================
// FILE: frontend/src/utils/historyForm.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Converts a car's "history and condition" answers between what the server
//   stores and what the form fields hold (all text), and counts how many of
//   the six questions are answered.
//     emptyHistoryForm()            blank form values
//     toHistoryForm(history)        server value -> form values
//     fromHistoryForm(form)         form values -> what is sent to the server
//     answeredCount(history)        0 to 6
//   These are the seller's own statements; the server checks them again.
// =============================================================

export function emptyHistoryForm() {
  return {
    owners: '', serviceHistory: 'unknown', accidentFree: 'unknown', logbookInHand: 'unknown',
    origin: 'unknown', inspected: false, inspectedBy: '', inspectionDate: '',
  };
}

export function toHistoryForm(h) {
  const base = emptyHistoryForm();
  if (!h || typeof h !== 'object') return base;
  return {
    owners: h.owners ? String(h.owners) : '',
    serviceHistory: h.serviceHistory || base.serviceHistory,
    accidentFree: h.accidentFree || base.accidentFree,
    logbookInHand: h.logbookInHand || base.logbookInHand,
    origin: h.origin || base.origin,
    inspected: !!h.inspected,
    inspectedBy: h.inspectedBy || '',
    inspectionDate: h.inspectionDate ? String(h.inspectionDate).slice(0, 10) : '',
  };
}

export function fromHistoryForm(f) {
  return {
    owners: f.owners === '' ? null : Number(f.owners),
    serviceHistory: f.serviceHistory,
    accidentFree: f.accidentFree,
    logbookInHand: f.logbookInHand,
    origin: f.origin,
    inspected: !!f.inspected,
    inspectedBy: f.inspected ? f.inspectedBy.trim() : '',
    inspectionDate: f.inspected && f.inspectionDate ? f.inspectionDate : null,
  };
}

export function answeredCount(h) {
  if (!h || typeof h !== 'object') return 0;
  return [
    !!h.owners,
    h.serviceHistory && h.serviceHistory !== 'unknown',
    h.accidentFree && h.accidentFree !== 'unknown',
    h.logbookInHand && h.logbookInHand !== 'unknown',
    h.origin && h.origin !== 'unknown',
    !!h.inspected,
  ].filter(Boolean).length;
}

// =============================================================
// END OF FILE: frontend/src/utils/historyForm.js
// PROJECT: Rotavo Motors
// =============================================================
