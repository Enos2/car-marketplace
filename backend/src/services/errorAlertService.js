// =============================================================
// FILE: backend/src/services/errorAlertService.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells the owner when the server starts failing, so a broken launch is
//   noticed in minutes instead of days.
//
//   Every server error (HTTP 5xx) is noted in memory (only the time, the
//   method, the path without its query string, the status and the request
//   id: never a message, a body or a person). When SPIKE_COUNT or more
//   errors happen within SPIKE_WINDOW_MINUTES, ONE alert goes out, and no
//   other alert for COOLDOWN_MINUTES, so a bad hour sends one email, not a
//   thousand.
//
//   The alert goes by email to ALERT_EMAIL (set it in the project-root
//   .env, next to SMTP_HOST). With no ALERT_EMAIL it is only written to the
//   server log. The counters live in the memory of one server process: with
//   several servers each one watches itself. A restart starts them from zero.
//
//   Pure functions with an injectable clock, so they are tested without
//   timers: record(), check(), snapshot(), reset().
// =============================================================

'use strict';

const SPIKE_COUNT = 10;
const SPIKE_WINDOW_MINUTES = 5;
const COOLDOWN_MINUTES = 60;
const KEEP_MINUTES = 24 * 60;
const MAX_KEPT = 5000;
const RECENT_SHOWN = 5;
const MIN_MS = 60 * 1000;

let events = [];
let lastAlertAt = 0;

/** Keep only a short, safe description of the failing request. */
function describe(entry) {
  const path = String((entry && entry.path) || '').split('?')[0].slice(0, 120)
    // ids in the path are replaced so one noisy route groups together
    .replace(/[a-f0-9]{24}/gi, ':id');
  return {
    status: Number(entry && entry.status) || 500,
    method: String((entry && entry.method) || '').toUpperCase().slice(0, 8),
    path,
    requestId: String((entry && entry.requestId) || '').slice(0, 64),
  };
}

function record(entry, now = Date.now()) {
  events.push({ at: now, ...describe(entry) });
  const cutoff = now - KEEP_MINUTES * MIN_MS;
  if (events.length > MAX_KEPT || (events[0] && events[0].at < cutoff)) {
    events = events.filter((e) => e.at >= cutoff).slice(-MAX_KEPT);
  }
}

function countSince(now, minutes) {
  const from = now - minutes * MIN_MS;
  return events.filter((e) => e.at >= from).length;
}

function snapshot(now = Date.now()) {
  return {
    last5Minutes: countSince(now, 5),
    lastHour: countSince(now, 60),
    last24Hours: countSince(now, KEEP_MINUTES),
    recent: events.slice(-RECENT_SHOWN).reverse().map(({ at, ...rest }) => ({ at: new Date(at).toISOString(), ...rest })),
  };
}

/**
 * Should an alert go out now? Marks the alert as sent when it says yes.
 * @returns {null | { count:number, windowMinutes:number, topPaths:Array<{path:string,count:number}>, recent:object[] }}
 */
function check(now = Date.now()) {
  const count = countSince(now, SPIKE_WINDOW_MINUTES);
  if (count < SPIKE_COUNT) return null;
  if (lastAlertAt && now - lastAlertAt < COOLDOWN_MINUTES * MIN_MS) return null;
  lastAlertAt = now;

  const from = now - SPIKE_WINDOW_MINUTES * MIN_MS;
  const tally = new Map();
  for (const e of events) if (e.at >= from) tally.set(`${e.method} ${e.path}`, (tally.get(`${e.method} ${e.path}`) || 0) + 1);
  const topPaths = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([path, n]) => ({ path, count: n }));
  return { count, windowMinutes: SPIKE_WINDOW_MINUTES, topPaths, recent: snapshot(now).recent };
}

/** The email for an alert (plain text, no personal data). */
function buildAlertEmail(alert, siteName = 'Rotavo Motors') {
  const lines = [
    `${siteName}: the server returned ${alert.count} errors in the last ${alert.windowMinutes} minutes.`,
    '',
    'Most affected routes:',
    ...alert.topPaths.map((p) => `  ${p.count} x ${p.path}`),
    '',
    'Latest request ids (search the server log for them):',
    ...alert.recent.map((r) => `  ${r.at}  ${r.status}  ${r.method} ${r.path}  ${r.requestId}`),
    '',
    `You will not get another alert for ${COOLDOWN_MINUTES} minutes.`,
  ];
  return { subject: `[${siteName}] Server errors are spiking`, text: lines.join('\n') };
}

function reset() {
  events = [];
  lastAlertAt = 0;
}

module.exports = {
  SPIKE_COUNT, SPIKE_WINDOW_MINUTES, COOLDOWN_MINUTES, MAX_KEPT,
  record, check, snapshot, buildAlertEmail, reset,
};

// =============================================================
// END OF FILE: backend/src/services/errorAlertService.js
// PROJECT: Rotavo Motors
// =============================================================