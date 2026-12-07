// =============================================================
// FILE: frontend/src/utils/offerFormat.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Helpers for price offers: turn what a person types (whole shillings
//   or dollars) into the minor units the server stores, and describe the
//   time left on an offer.
// =============================================================

/** "4,500,000" or "4500000" -> 450000000 (minor units), or null when it is not a clean number. */
export function toMinor(text) {
  const cleaned = String(text || '').replace(/[,\s]/g, '');
  if (!/^\d{1,12}$/.test(cleaned)) return null;
  const n = Number(cleaned) * 100;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Time left like "2 days left", "5 hours left" or "Closing soon". */
/** Same as timeLeft but in the visitor's language: pass t from useI18n(). */
export function timeLeftT(t, expiresAt, now = Date.now()) {
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return t('offer.closing');
  const hours = Math.floor(ms / 3600000);
  if (hours >= 48) return t('offer.daysLeft', { count: Math.floor(hours / 24) });
  if (hours >= 1) return t(hours === 1 ? 'offer.hoursOne' : 'offer.hoursMany', { count: hours });
  return t('offer.lessHour');
}

export function timeLeft(expiresAt, now = Date.now()) {
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return 'Closing soon';
  const hours = Math.floor(ms / 3600000);
  if (hours >= 48) return `${Math.floor(hours / 24)} days left`;
  if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'} left`;
  return 'Less than an hour left';
}

// =============================================================
// END OF FILE: frontend/src/utils/offerFormat.js
// PROJECT: Rotavo Motors
// =============================================================
