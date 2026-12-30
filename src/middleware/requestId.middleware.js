'use strict';

const crypto = require('crypto');

/**
 * Attaches a unique correlation ID to every request and echoes it back
 * in the X-Request-Id response header for easier debugging and log tracing.
 */
function requestIdMiddleware(req, res, next) {
  const incomingId = req.get('x-request-id');
  const requestId =
    incomingId && incomingId.trim().length <= 128
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

module.exports = requestIdMiddleware;
