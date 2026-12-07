// =============================================================
// FILE: backend/src/services/sellerContactService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Decides what contact details a signed-in buyer may see for a listing's
//   seller. Pure (no database), so it is easy to test.
//     - The seller must have switched on "show my phone" (showPhone).
//     - The saved public phone must be a valid Kenyan mobile number; it is
//       returned in international form, +2547XXXXXXXX or +2541XXXXXXXX.
//     - whatsapp is true only when the seller also enabled WhatsApp.
//     - The email address is never returned here.
//   Anything else gives { available: false } and no hint why, so a buyer
//   cannot tell a hidden number from a missing one.
// =============================================================

'use strict';

const { normalizePhone } = require('./paymentRules');

/**
 * @param {{ contactPreferences?: { showPhone?: boolean, whatsappEnabled?: boolean } } | null} seller
 * @param {{ publicPhone?: string } | null} profile
 * @returns {{ available: false } | { available: true, phone: string, whatsapp: boolean }}
 */
function buildContact(seller, profile) {
  const prefs = (seller && seller.contactPreferences) || {};
  if (prefs.showPhone !== true) return { available: false };
  const msisdn = normalizePhone(profile && profile.publicPhone);
  if (!msisdn) return { available: false };
  return { available: true, phone: `+${msisdn}`, whatsapp: prefs.whatsappEnabled === true };
}

module.exports = { buildContact };

// =============================================================
// END OF FILE: backend/src/services/sellerContactService.js
// PROJECT: Rotavo Motors
// =============================================================
