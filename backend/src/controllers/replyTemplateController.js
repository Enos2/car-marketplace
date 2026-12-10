// =============================================================
// FILE: backend/src/controllers/replyTemplateController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   A seller's quick replies, mounted under /api/messages/templates.
//     GET    /templates        the seller's own replies, newest first
//     POST   /templates        { title, body } save one (at most 20)
//     DELETE /templates/:id    remove one of their own
//   Replies are private: every query is limited to the signed-in owner, and
//   someone else's id answers 404.
// =============================================================

'use strict';

const ReplyTemplate = require('../models/ReplyTemplate');
const { MAX_TEMPLATES, cleanTemplate } = require('../services/replyTemplateService');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

const toPublic = (t) => ({ id: String(t._id), title: t.title, body: t.body });

const listTemplates = asyncHandler(async (req, res) => {
  const rows = await ReplyTemplate.find({ owner: req.userId }).sort({ createdAt: -1 }).limit(MAX_TEMPLATES).lean();
  res.json({ data: rows.map(toPublic), limit: MAX_TEMPLATES });
});

const createTemplate = asyncHandler(async (req, res) => {
  const fields = cleanTemplate(req.body);
  const count = await ReplyTemplate.countDocuments({ owner: req.userId });
  if (count >= MAX_TEMPLATES) {
    throw ApiError.badRequest(`You can keep at most ${MAX_TEMPLATES} quick replies. Delete one first.`);
  }
  const doc = await ReplyTemplate.create({ owner: req.userId, ...fields });
  res.status(201).json({ data: toPublic(doc) });
});

const deleteTemplate = asyncHandler(async (req, res) => {
  const removed = await ReplyTemplate.findOneAndDelete({ _id: req.params.id, owner: req.userId });
  if (!removed) throw ApiError.notFound('Quick reply not found');
  res.json({ ok: true });
});

module.exports = { listTemplates, createTemplate, deleteTemplate, _internal: { toPublic } };

// =============================================================
// END OF FILE: backend/src/controllers/replyTemplateController.js
// PROJECT: Rotavo Motors
// =============================================================