// =============================================================
// FILE: backend/src/utils/ApiError.js
// PROJECT: Rotavo Motors
// =============================================================
// Purpose:
//   Typed error class for HTTP errors. Thrown anywhere in the
//   request lifecycle; caught by the centralized error handler.
//   Avoids leaking stack traces or internals to clients.
//
//   Optional machine-readable `code` (for example CSRF_INVALID or
//   MFA_REQUIRED) lets the frontend react without parsing text.
// =============================================================

'use strict';

class ApiError extends Error {
  /**
   * @param {number} status  HTTP status code
   * @param {string} message Safe, client-facing message
   * @param {object} [details] Optional field-level detail (e.g. validation)
   * @param {string} [code] Optional machine-readable error code
   */
  constructor(status, message, details, code) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
    this.isApiError = true;
    Error.captureStackTrace(this, this.constructor);
  }

  /** Attach a machine-readable code and return the same error. */
  withCode(code) {
    this.code = code;
    return this;
  }

  static badRequest(msg = 'Bad request', details) {
    return new ApiError(400, msg, details);
  }
  static unauthorized(msg = 'Unauthorized') {
    return new ApiError(401, msg);
  }
  static forbidden(msg = 'Forbidden') {
    return new ApiError(403, msg);
  }
  static notFound(msg = 'Not found') {
    return new ApiError(404, msg);
  }
  static conflict(msg = 'Conflict') {
    return new ApiError(409, msg);
  }
  static tooMany(msg = 'Too many requests') {
    return new ApiError(429, msg);
  }
  static internal(msg = 'Server error') {
    return new ApiError(500, msg);
  }
}

module.exports = ApiError;

// =============================================================
// END OF FILE: backend/src/utils/ApiError.js
// =============================================================
