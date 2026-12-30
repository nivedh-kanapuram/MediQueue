'use strict';

const { rateLimit } = require('express-rate-limit');
const { env } = require('../config/env');
const { ERROR_CODES } = require('../config/constants');

/**
 * Protects login/register endpoints against brute-force attempts.
 */
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: ERROR_CODES.CONFLICT,
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});

module.exports = {
  authRateLimiter,
};
