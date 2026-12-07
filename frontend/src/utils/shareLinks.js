// =============================================================
// FILE: frontend/src/utils/shareLinks.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Small pure helpers that build the links used by the Call / WhatsApp
//   and Share buttons on a vehicle page.
//     whatsappLink('+254712345678', 'Hello')  -> https://wa.me/254712345678?text=Hello
//     shareUrl('abc', 'https://site')         -> https://site/vehicles/abc
//   Only digits go into the wa.me number and the message is URL-encoded, so
//   nothing typed by a seller or buyer can change the link's destination.
// =============================================================

export function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function shareUrl(vehicleId, origin) {
  return `${origin}/vehicles/${encodeURIComponent(String(vehicleId))}`;
}

// =============================================================
// END OF FILE: frontend/src/utils/shareLinks.js
// PROJECT: Rotavo Motors
// =============================================================
