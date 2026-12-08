// =============================================================
// FILE: backend/src/services/photoOrderService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Puts a listing's photos in the order a seller chose. Pure (no database).
//     orderPhotos(images, orderedIds)  -> the same photos in the new order,
//                                         numbered 0..n-1, first one primary
//     withPrimaryFirst(images, imageId) -> ids with one photo moved to the
//                                         front, the rest keeping their order
//   The list of ids must name EVERY existing photo exactly once, so a stale
//   screen (a photo was added or deleted meanwhile) is refused instead of
//   silently losing a photo. Photos keep all their other fields.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const idOf = (img) => String(img && img._id);

function orderPhotos(images, orderedIds) {
  const list = Array.isArray(images) ? images : [];
  if (!Array.isArray(orderedIds) || orderedIds.some((v) => typeof v !== 'string')) {
    throw ApiError.badRequest('Send the photo ids in the order you want');
  }
  const byId = new Map(list.map((img) => [idOf(img), img]));
  const unique = new Set(orderedIds);
  if (unique.size !== orderedIds.length) throw ApiError.badRequest('Each photo can appear only once');
  if (orderedIds.length !== list.length || orderedIds.some((id) => !byId.has(id))) {
    throw new ApiError(409, 'Your photos changed. Reload the page and try again.', undefined, 'PHOTOS_CHANGED');
  }
  return orderedIds.map((id, index) => ({ ...byId.get(id), order: index, isPrimary: index === 0 }));
}

function withPrimaryFirst(images, imageId) {
  const ids = (Array.isArray(images) ? images : []).map(idOf);
  if (!ids.includes(String(imageId))) throw ApiError.notFound('Image not found');
  return [String(imageId), ...ids.filter((id) => id !== String(imageId))];
}

module.exports = { orderPhotos, withPrimaryFirst };

// =============================================================
// END OF FILE: backend/src/services/photoOrderService.js
// PROJECT: Rotavo Motors
// =============================================================
