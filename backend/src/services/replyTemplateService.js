// =============================================================
// FILE: backend/src/services/replyTemplateService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Checks the text of a seller's quick reply. Pure (no database).
//     cleanTemplate({ title, body })  { title, body } ready to store,
//                                     or a 400 with a clear message
//   Title: 1 to 40 characters. Body: 1 to 1000 characters (a message may be
//   up to 2000, so a template always fits). Control characters are removed.
//   MAX_TEMPLATES is how many one seller may keep.
// =============================================================

'use strict';

const ApiError = require('../utils/ApiError');

const MAX_TEMPLATES = 20;
const TITLE_MAX = 40;
const BODY_MAX = 1000;

function clean(raw, name, max, keepNewlines) {
  if (typeof raw !== 'string') throw ApiError.badRequest(`${name} is required`);
  const re = keepNewlines ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g;
  const text = raw.replace(re, keepNewlines ? '' : ' ').trim();
  const value = keepNewlines ? text : text.replace(/\s+/g, ' ');
  if (value.length < 1) throw ApiError.badRequest(`${name} cannot be empty`);
  if (value.length > max) throw ApiError.badRequest(`${name} must be at most ${max} characters`);
  return value;
}

function cleanTemplate(input) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    title: clean(src.title, 'Title', TITLE_MAX, false),
    body: clean(src.body, 'Reply text', BODY_MAX, true),
  };
}

module.exports = { MAX_TEMPLATES, TITLE_MAX, BODY_MAX, cleanTemplate };

// =============================================================
// END OF FILE: backend/src/services/replyTemplateService.js
// PROJECT: Rotavo Motors
// =============================================================