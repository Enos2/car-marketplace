// =============================================================
// FILE: backend/src/models/ViewMark.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Remembers that "this visitor already viewed this listing today", so
//   refreshing the page does not inflate a listing's view count. The key
//   is a keyed hash, so no IP address or browser string is stored. Rows
//   delete themselves after 24 hours.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const viewMarkSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    createdAt: { type: Date, default: Date.now, expires: 24 * 60 * 60 },
  },
  { versionKey: false }
);

module.exports = mongoose.model('ViewMark', viewMarkSchema);

// =============================================================
// END OF FILE: backend/src/models/ViewMark.js
// PROJECT: Rotavo Motors
// =============================================================
