// =============================================================
// FILE: backend/src/middleware/upload.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Multer setup for vehicle photo uploads. Memory storage only:
//   nothing is written to disk until imageService has checked the
//   real file signature, pixel size and re-encoded the picture.
//
//   This filter is only an EARLY, cheap check on the browser-supplied
//   MIME type (it saves bandwidth for obviously wrong files). It is
//   never trusted: imageService inspects the actual bytes.
//
//   Limits: 10 files per request, 8 MB per file, no extra form
//   fields, no extra file fields.
// =============================================================

'use strict';

const multer = require('multer');
const ApiError = require('../utils/ApiError');

const MAX_FILES = 10;
const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per file
const EARLY_MIME_ALLOWLIST = ['image/jpeg', 'image/png', 'image/webp'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: MAX_FILES,
    fields: 0,
    parts: MAX_FILES,
    fieldNameSize: 20,
  },
  fileFilter: (req, file, cb) => {
    if (!EARLY_MIME_ALLOWLIST.includes(file.mimetype)) {
      return cb(ApiError.badRequest('Only JPEG, PNG or WebP images are accepted'));
    }
    return cb(null, true);
  },
});

function handleMulterErrors(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case 'LIMIT_FILE_SIZE':
        return next(ApiError.badRequest('File too large (max 8 MB per photo)'));
      case 'LIMIT_FILE_COUNT':
      case 'LIMIT_PART_COUNT':
        return next(ApiError.badRequest(`Too many files (max ${MAX_FILES} per upload)`));
      case 'LIMIT_UNEXPECTED_FILE':
        return next(ApiError.badRequest('Unexpected upload field'));
      default:
        return next(ApiError.badRequest('Upload could not be processed'));
    }
  }
  return next(err);
}

const uploadVehicleImages = (req, res, next) => {
  upload.array('images', MAX_FILES)(req, res, (err) => {
    if (err) return handleMulterErrors(err, req, res, next);
    return next();
  });
};

module.exports = { uploadVehicleImages, MAX_FILES, MAX_FILE_BYTES };

// =============================================================
// END OF FILE: backend/src/middleware/upload.js
// =============================================================
