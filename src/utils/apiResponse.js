'use strict';

/**
 * Consistent JSON response helpers so every MediQueue endpoint returns a
 * predictable envelope for Postman, future frontends, and automated tests.
 */

function sendSuccess(res, { statusCode = 200, message = 'Success', data = null, meta = undefined } = {}) {
  const payload = {
    success: true,
    message,
    data,
  };

  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

function sendError(res, { statusCode = 500, code = 'INTERNAL_ERROR', message = 'Internal Server Error', details = null, requestId = null, stack = undefined } = {}) {
  const error = {
    code,
    message,
  };

  if (details !== null && details !== undefined) {
    error.details = details;
  }

  if (stack !== undefined) {
    error.stack = stack;
  }

  const payload = {
    success: false,
    error,
  };

  if (requestId) {
    payload.requestId = requestId;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  sendSuccess,
  sendError,
};
