// =============================================================
// FILE: frontend/src/services/reportCrash.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Tells the server "a page crashed in someone's browser" so the team can see
//   it in the server log (POST /api/client-errors). Called from the error
//   boundary (components/ErrorBoundary.jsx).
//
//   What is sent: only a short error name, a short message (cut to 200
//   characters) and the page PATH without its query string or hash. The stack
//   trace, cookies, form values and the full address are never sent.
//   At most 3 reports are sent per page load, and a failing send is ignored,
//   so reporting can never make a crash worse or flood the server.
// =============================================================

import api from './api';

const MAX_NAME = 60;
const MAX_MESSAGE = 200;
const MAX_PATH = 120;
const MAX_REPORTS = 3;

let sent = 0;

function text(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** The small, safe object that is sent. Never throws, whatever it is given. */
export function buildReport(error, path) {
  const e = error && typeof error === 'object' ? error : {};
  const rawMessage = typeof error === 'string' ? error : e.message;
  const cleanPath = typeof path === 'string' ? path.split(/[?#]/)[0] : '';
  return {
    name: text(e.name, MAX_NAME) || 'Error',
    message: text(rawMessage, MAX_MESSAGE),
    path: cleanPath.slice(0, MAX_PATH),
  };
}

/** Fire and forget. */
export function reportCrash(error, path) {
  if (sent >= MAX_REPORTS) return;
  sent += 1;
  try {
    Promise.resolve(api.post('/client-errors', buildReport(error, path))).catch(() => {});
  } catch {
    // reporting must never throw
  }
}

// =============================================================
// END OF FILE: frontend/src/services/reportCrash.js
// PROJECT: Rotavo Motors
// =============================================================