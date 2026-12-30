'use strict';

const AppError = require('../utils/AppError');
const { ERROR_CODES } = require('../config/constants');

/**
 * Generic Zod validation middleware.
 * Validates any combination of `body`, `params`, and `query`.
 *
 * Express 5 note: `req.query` is a getter-only property in Express 5,
 * so validated outputs are always stored cleanly on `req.validated`.
 * We also write sanitized `body` back to `req.body` for convenience.
 */
function validate(schemas = {}) {
  return function validateRequest(req, _res, next) {
    const issues = [];
    const validated = {};

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) {
        continue;
      }

      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        validated[part] = result.data;
      }
    }

    if (issues.length > 0) {
      return next(
        new AppError(
          'Request validation failed',
          422,
          ERROR_CODES.VALIDATION_ERROR,
          issues
        )
      );
    }

    req.validated = {
      ...(req.validated || {}),
      ...validated,
    };

    if (validated.body !== undefined) {
      req.body = validated.body;
    }

    return next();
  };
}

module.exports = validate;
