// =============================================================
// FILE: backend/src/controllers/clientErrorController.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   POST /api/client-errors   { name, message, path }
//   Lets the website tell the server "a page crashed in someone's
//   browser", so the team can see it in the server log. Nothing is
//   stored in the database and nothing personal is kept:
//     - only three short fields are read; everything else is ignored
//     - each is cut to a fixed length (text is never trusted)
//     - the page path loses its query string and hash (they can hold
//       tokens or search words) and any long id-like segment
//     - the log writer also redacts secrets and connection strings
//     - the browser name comes from the request header, cut short
//   The answer is always 204 with no body, so the endpoint cannot be
//   used to learn anything about the server.
// =============================================================

'use strict';

const logger = require('../utils/logger');

const MAX_NAME = 60;
const MAX_MESSAGE = 200;
const MAX_PATH = 120;
const MAX_AGENT = 120;

function clip(value, max) {
  if (typeof value !== 'string') return '';
  // Remove control characters so one report cannot fake extra log lines.
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/** Keep only the path: no query, no hash, and long id-like segments become ":id". */
function safePath(value) {
  const raw = clip(value, 400).split(/[?#]/)[0];
  const cleaned = raw
    .split('/')
    .map((seg) => (/^[0-9a-fA-F]{12,}$/.test(seg) || seg.length > 40 ? ':id' : seg))
    .join('/');
  return cleaned.slice(0, MAX_PATH);
}

function reportClientError(req, res) {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  logger.warn('client error', {
    name: clip(body.name, MAX_NAME),
    message: clip(body.message, MAX_MESSAGE),
    path: safePath(body.path),
    agent: clip(req.get('user-agent'), MAX_AGENT),
  });
  res.status(204).end();
}

module.exports = { reportClientError, _internal: { clip, safePath } };

// =============================================================
// END OF FILE: backend/src/controllers/clientErrorController.js
// PROJECT: Rotavo Motors
// =============================================================