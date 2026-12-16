// =============================================================
// FILE: backend/src/middleware/errorHandler.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Centralised error handler for Rotavo Motors. Converts known
//   error shapes (ApiError, Mongoose, JWT, body-parser) into safe
//   JSON responses. Never leaks stack traces, query details or
//   database values in production: an unexpected 5xx there is a plain
//   "Server error" with no internal code or details.
//
//   Response shape: { error: string, code?: string, details?: any,
//   requestId?: string }
//   `code` is a stable machine-readable value (for example
//   CSRF_INVALID, MFA_REQUIRED) that the frontend can react to.
//   `requestId` matches the X-Request-Id header and the server log
//   line, so a user can quote it and support can find the failure.
//
//   Server errors (5xx) are also counted by services/errorAlertService.js.
//   A burst of them sends one alert email to ALERT_EMAIL (or a log line when
//   it is not set). That step can never change or delay the response.
// =============================================================

'use strict';

const env = require('../config/env');
const logger = require('../utils/logger');
const errorAlerts = require('../services/errorAlertService');
const emailService = require('../services/emailService');

/** Count a server error and send the spike alert when due. Never throws. */
function watchServerError(req, status) {
  try {
    errorAlerts.record({
      status,
      method: req.method,
      path: req.originalUrl ? req.originalUrl.split('?')[0] : '',
      requestId: req.id,
    });
    const alert = errorAlerts.check();
    if (!alert) return;
    logger.error('Server error spike', { count: alert.count, windowMinutes: alert.windowMinutes, topPaths: alert.topPaths });
    const to = (process.env.ALERT_EMAIL || '').trim();
    if (to) {
      const mail = errorAlerts.buildAlertEmail(alert);
      Promise.resolve(emailService.send({ to, subject: mail.subject, text: mail.text })).catch(() => {});
    }
  } catch (e) {
    // monitoring must never break error handling
  }
}

function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Server error';
  let details = err.details;
  let code = err.code && typeof err.code === 'string' ? err.code : undefined;

  // Mongoose validation
  if (err.name === 'ValidationError') {
    status = 400;
    message = 'Validation failed';
    details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  }

  // Mongoose bad ObjectId or bad value type
  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid identifier or value';
    details = undefined;
  }

  // Mongo duplicate key. Never echo the conflicting values back.
  if (err.code === 11000) {
    status = 409;
    const pattern = err.keyPattern || {};
    if (pattern.slotKeys) {
      message = 'That time slot is already booked';
      code = 'SLOT_TAKEN';
    } else if (pattern.email) {
      message = 'An account with this email already exists';
    } else {
      message = 'This record already exists';
    }
    details = undefined;
  }

  // Malformed JSON or oversized request bodies
  if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed request body';
  }
  if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  }

  // JWT errors should normally be caught before here, but be safe.
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    status = 401;
    message = 'Invalid or expired token';
  }

  if (!Number.isInteger(status) || status < 400 || status > 599) status = 500;

  if (status >= 500) {
    watchServerError(req, status);
    logger.error('Unhandled request error', {
      requestId: req.id,
      message: err.message,
      stack: env.isDev ? err.stack : undefined,
      path: req.originalUrl ? req.originalUrl.split('?')[0] : '',
      method: req.method,
    });
    // Do not reveal internal messages for unexpected failures in production.
    // Same for a driver or system error code (ECONNREFUSED, a Mongo code name)
    // and for any details object it carries: both can name internal hosts.
    if (env.isProd && !err.isApiError) {
      message = 'Server error';
      code = undefined;
      details = undefined;
    }
  }

  const body = { error: message };
  if (code) body.code = code;
  if (details) body.details = details;
  if (req.id) body.requestId = req.id;
  if (env.isDev && status >= 500) body.stack = err.stack;

  res.status(status).json(body);
}

module.exports = errorHandler;

// =============================================================
// END OF FILE: backend/src/middleware/errorHandler.js
// PROJECT: Rotavo Motors
// =============================================================