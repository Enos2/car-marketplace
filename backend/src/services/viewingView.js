// =============================================================
// FILE: backend/src/services/viewingView.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   What the people in a viewing booking (the buyer and the seller) may
//   see of it. Never included for them: the administrators' internal note,
//   the internal slot-reservation keys, the soft-delete marker, and the
//   car photos' fraud fingerprints and storage keys. Administrators keep
//   the internal note.
// =============================================================

'use strict';

const HIDDEN = ['adminNote', 'slotKeys', 'deletedAt'];

/**
 * @param {object} viewing a booking (plain object or database document)
 * @param {{ admin?: boolean }} [opts]
 */
function forParticipant(viewing, opts = {}) {
  const o = viewing && typeof viewing.toObject === 'function' ? viewing.toObject() : { ...viewing };
  for (const key of HIDDEN) {
    if (key === 'adminNote' && opts.admin) continue;
    delete o[key];
  }
  if (o.vehicle && typeof o.vehicle === 'object' && Array.isArray(o.vehicle.images)) {
    o.vehicle = {
      ...o.vehicle,
      images: o.vehicle.images.map((img) => {
        const { sha256, phash, storageKey, ...rest } = img; // eslint-disable-line no-unused-vars
        return rest;
      }),
    };
  }
  return o;
}

module.exports = { forParticipant };

// =============================================================
// END OF FILE: backend/src/services/viewingView.js
// PROJECT: Rotavo Motors
// =============================================================