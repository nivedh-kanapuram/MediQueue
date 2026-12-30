'use strict';

const jwt = require('jsonwebtoken');
const AppError = require('./AppError');
const { env } = require('../config/env');
const { ERROR_CODES } = require('../config/constants');

function getJwtSecret() {
  if (!env.JWT_SECRET) {
    throw new AppError(
      'JWT_SECRET is not configured on the server',
      500,
      ERROR_CODES.INTERNAL_ERROR
    );
  }
  return env.JWT_SECRET;
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      tv: user.tokenVersion || 0,
    },
    getJwtSecret(),
    {
      expiresIn: env.JWT_EXPIRES_IN,
      issuer: 'mediqueue-api',
    }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    issuer: 'mediqueue-api',
  });
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
};
