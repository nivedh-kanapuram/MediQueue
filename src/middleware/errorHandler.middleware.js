'use strict';

const AppError = require('../utils/AppError');
const { ERROR_CODES } = require('../config/constants');
const { env } = require('../config/env');
const { sendError } = require('../utils/apiResponse');

/**
 * 404 handler mounted AFTER all valid routes.
 */
function notFoundHandler(req, _res, next) {
  next(
    new AppError(
      `Route not found: ${req.method} ${req.originalUrl}`,
      404,
      ERROR_CODES.NOT_FOUND
    )
  );
}

/**
 * Centralized 4-argument Express error-handling middleware.
 * Translates known errors into clean HTTP responses and hides internal
 * stack traces in production.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || ERROR_CODES.INTERNAL_ERROR;
  let message = err.isOperational ? err.message : 'Something went wrong on the server';
  let details = err.isOperational ? err.details : null;

  // Handle malformed JSON payloads rejected by express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    code = ERROR_CODES.INVALID_JSON;
    message = 'Malformed JSON in request body';
    details = null;
  }

  // Handle unexpected Zod errors thrown directly inside services/controllers
  if (err.name === 'ZodError' && Array.isArray(err.issues)) {
    statusCode = 422;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Request validation failed';
    details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
  }

  // Handle Mongoose invalid ObjectId CastError
  if (err.name === 'CastError') {
    statusCode = 400;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = `Invalid ${err.path || 'identifier'} format`;
    details = null;
  }

  // Handle Mongoose schema validation errors
  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 422;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Database validation failed';
    details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  }

  // Handle MongoDB duplicate key errors (unique index violations)
  if (err.code === 11000) {
    statusCode = 409;
    code = ERROR_CODES.CONFLICT;
    const fields = err.keyValue ? Object.keys(err.keyValue).join(', ') : 'unique field';
    message = `Duplicate value for ${fields}`;
    details = null;
  }

  // Log server errors (and unexpected non-operational failures)
  if (statusCode >= 500 && env.NODE_ENV !== 'test') {
    console.error(`[ERROR] [${req.requestId || 'no-id'}] ${req.method} ${req.originalUrl}:`, err);
  }

  return sendError(res, {
    statusCode,
    code,
    message,
    details,
    requestId: req.requestId || null,
    stack: env.NODE_ENV === 'development' ? err.stack : undefined,
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
