// =============================================================
// FILE: backend/src/services/auditSummary.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   The words of `npm run audit:summary` (scripts/auditSummary.js): how big
//   the audit log is, how fast it grows, and which kinds of entries fill it.
//   It helps decide how long to keep the log (no retention period is set yet).
//
//   parseDays(argv)     the --days value, 1 to 365, default 7.
//   buildSummary(...)   plain numbers from the database answers.
//   formatReport(s)     the text the command prints.
//
//   Only counts, action names and dates are ever used. No address, browser,
//   email, account id or entry details go through here.
// =============================================================

'use strict';

const DEFAULT_DAYS = 7;
const MAX_DAYS = 365;
const TOP_ACTIONS = 15;

function parseDays(argv) {
  const list = Array.isArray(argv) ? argv : [];
  const i = list.indexOf('--days');
  if (i === -1) return DEFAULT_DAYS;
  const n = Number(list[i + 1]);
  if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) throw new Error(`--days must be a whole number from 1 to ${MAX_DAYS}`);
  return n;
}

const whole = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n)) : 0);
const fmt = (n) => String(whole(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : 'none');

/**
 * @param {{ days: number, total: number, oldest?: any, newest?: any, inWindow: number,
 *           byAction?: {_id: string, count: number}[], perDay?: {_id: string, count: number}[], strangerEntries?: number }} r
 */
function buildSummary(r) {
  const days = Number(r.days) || DEFAULT_DAYS;
  const inWindow = whole(r.inWindow);
  const byAction = (Array.isArray(r.byAction) ? r.byAction : [])
    .filter((x) => x && typeof x._id === 'string' && x._id && whole(x.count) > 0)
    .map((x) => ({ action: x._id, count: whole(x.count) }))
    .sort((a, b) => b.count - a.count || a.action.localeCompare(b.action))
    .slice(0, TOP_ACTIONS);
  const perDay = (Array.isArray(r.perDay) ? r.perDay : [])
    .filter((x) => x && typeof x._id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x._id))
    .map((x) => ({ day: x._id, count: whole(x.count) }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const perDayAverage = Math.round(inWindow / days);
  return {
    days,
    total: whole(r.total),
    oldest: r.oldest || null,
    newest: r.newest || null,
    inWindow,
    perDayAverage,
    perYearEstimate: perDayAverage * 365,
    byAction,
    perDay,
    strangerEntries: whole(r.strangerEntries),
  };
}

function formatReport(s) {
  const lines = [
    'Audit log summary (counts only: no addresses, browsers, emails or entry details)',
    '',
    `Entries in the log:   ${fmt(s.total)}`,
    `Oldest entry:         ${day(s.oldest)}`,
    `Newest entry:         ${day(s.newest)}`,
    '',
    `Last ${s.days} day${s.days === 1 ? '' : 's'}:          ${fmt(s.inWindow)} entries, about ${fmt(s.perDayAverage)} a day`,
    `At that rate:         about ${fmt(s.perYearEstimate)} entries a year`,
    `From strangers:       ${fmt(s.strangerEntries)} entries with no account (wrong sign-ins, reset requests and refused sign-ups for unknown addresses)`,
    '',
    `Busiest kinds of entry (top ${TOP_ACTIONS}):`,
    ...(s.byAction.length ? s.byAction.map((a) => `  ${String(fmt(a.count)).padStart(9)}  ${a.action}`) : ['  none']),
    '',
    'Entries per day (Nairobi time):',
    ...(s.perDay.length ? s.perDay.map((d) => `  ${d.day}  ${fmt(d.count)}`) : ['  none']),
    '',
    'The log is append-only and nothing removes old entries. Deciding how long to keep them',
    '(for example 12 or 24 months) is a policy choice for the owner; this report shows what',
    'that choice would affect.',
  ];
  return lines.join('\n');
}

module.exports = { DEFAULT_DAYS, MAX_DAYS, TOP_ACTIONS, parseDays, buildSummary, formatReport };

// =============================================================
// END OF FILE: backend/src/services/auditSummary.js
// PROJECT: Rotavo Motors
// =============================================================