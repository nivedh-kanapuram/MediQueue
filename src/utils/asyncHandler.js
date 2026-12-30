'use strict';

/**
 * Wraps async controllers/middleware so rejected Promises automatically
 * pass errors to Express's centralized error handler via `next(err)`.
 * (Also good practice to teach alongside Express 4/5 error flow.)
 */
function asyncHandler(fn) {
  return function wrappedAsyncHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
