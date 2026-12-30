'use strict';

const { ERROR_CODES } = require('../config/constants');

/**
 * Operational application error class.
 * Lets services throw meaningful HTTP errors (statusCode + machine-readable code)
 * without coupling business logic to Express's `res` object.
 */
class AppError extends Error {
  constructor(
    message,
    statusCode = 500,
    code = ERROR_CODES.INTERNAL_ERROR,
    details = null
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
