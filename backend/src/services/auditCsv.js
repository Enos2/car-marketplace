// =============================================================
// FILE: backend/src/services/auditCsv.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The audit-log download (no database here, tested).
//     - buildFilter({action, from, to})  the database filter: action starts
//       with the text given, createdAt between two dates (YYYY-MM-DD, whole
//       days, Nairobi is not applied: dates are read as UTC days). A bad date
//       is a 400 error, never ignored silently.
//       The action box may hold up to 6 terms separated by commas (any one
//       may match), and a term that begins with "=" must match the whole
//       action name: "=auth.password.reset" does not also find
//       "auth.password.reset.requested". Every term is escaped first.
//     - buildAuditCsv(logs)  one line per entry: time (ISO), actor email,
//       actor name, action, target type, target id, ip and details (the
//       metadata as JSON, cut at 500 characters).
//   Cells are escaped by revenueCsv.cell so a spreadsheet can never run
//   text as a formula. CRLF lines and a byte-order mark for Excel.
//   Only admins reach this (see adminRoutes.js).
// =============================================================

'use strict';

const { cell } = require('./revenueCsv');
const ApiError = require('../utils/ApiError');

const BOM = '\uFEFF';
const COLUMNS = ['time', 'actor_email', 'actor_name', 'action', 'target_type', 'target_id', 'ip', 'details'];
const DAY_MS = 24 * 60 * 60 * 1000;

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDay(v, name) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw ApiError.badRequest(`${name} must look like 2026-12-31`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw ApiError.badRequest(`${name} is not a real date`);
  return d;
}

const MAX_TERMS = 6;
const MAX_TERM_LENGTH = 60;

/** "a, =b.c" -> /^(?:a|b\.c$)/ or null when no usable term is left. */
function actionPattern(text) {
  if (typeof text !== 'string') return null;
  const parts = text
    .slice(0, 400)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, MAX_TERMS)
    .map((t) => {
      const exact = t.startsWith('=');
      const body = (exact ? t.slice(1) : t).trim().slice(0, MAX_TERM_LENGTH);
      return body ? escapeRegex(body) + (exact ? '$' : '') : '';
    })
    .filter(Boolean);
  return parts.length ? new RegExp(`^(?:${parts.join('|')})`) : null;
}

function buildFilter({ action, from, to } = {}) {
  const filter = {};
  const pattern = actionPattern(action);
  if (pattern) filter.action = pattern;
  const start = parseDay(from, 'from');
  const end = parseDay(to, 'to');
  if (start && end && end < start) throw ApiError.badRequest('to must not be before from');
  if (start || end) {
    filter.createdAt = {};
    if (start) filter.createdAt.$gte = start;
    if (end) filter.createdAt.$lt = new Date(end.getTime() + DAY_MS);
  }
  return filter;
}

function details(meta) {
  if (meta === undefined || meta === null || (typeof meta === 'object' && Object.keys(meta).length === 0)) return '';
  let s;
  try { s = JSON.stringify(meta); } catch { s = ''; }
  return (s || '').slice(0, 500);
}

function rowFor(l) {
  const actor = l.actor && typeof l.actor === 'object' ? l.actor : {};
  return [
    l.createdAt ? new Date(l.createdAt).toISOString() : '',
    actor.email, actor.name, l.action, l.targetType, l.targetId ? String(l.targetId) : '', l.ip, details(l.metadata),
  ];
}

/** @param {object[]} logs @returns {string} */
function buildAuditCsv(logs) {
  const rows = [COLUMNS, ...(Array.isArray(logs) ? logs : []).map(rowFor)];
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

module.exports = { COLUMNS, buildFilter, buildAuditCsv };

// =============================================================
// END OF FILE: backend/src/services/auditCsv.js
// PROJECT: Rotavo Motors
// =============================================================