// =============================================================
// FILE: backend/src/models/ReplyTemplate.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A seller's saved quick reply ("Still available, viewing is possible
//   Saturday ...") that can be dropped into a conversation with one click.
//   Private to its owner. See services/replyTemplateService.js for limits.
// =============================================================

'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const replyTemplateSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 40 },
    body: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model('ReplyTemplate', replyTemplateSchema);

// =============================================================
// END OF FILE: backend/src/models/ReplyTemplate.js
// PROJECT: Rotavo Motors
// =============================================================