'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');

const { env } = require('./config/env');
const { ERROR_CODES } = require('./config/constants');
const AppError = require('./utils/AppError');
const requestIdMiddleware = require('./middleware/requestId.middleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler.middleware');
const apiV1Routes = require('./routes');

function createApp() {
  const app = express();

  // Disable X-Powered-By header (also handled by helmet)
  app.disable('x-powered-by');

  // 1. Correlation ID for every incoming request
  app.use(requestIdMiddleware);

  // 2. Security headers
  app.use(helmet());

  // 3. CORS policy (allow Postman/curl with no Origin header; enforce allowlist for browsers)
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.CORS_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(
          new AppError(
            `Origin ${origin} is not allowed by CORS policy`,
            403,
            ERROR_CODES.FORBIDDEN
          )
        );
      },
      credentials: true,
    })
  );

  // 4. HTTP request logging (skip noisy logs during automated tests)
  if (env.NODE_ENV !== 'test') {
    morgan.token('req-id', (req) => req.requestId || '-');
    app.use(morgan(':method :url :status :response-time ms [reqId=:req-id]'));
  }

  // 5. Built-in body parsers with safe size limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // 6. Versioned API routes
  app.use(env.API_PREFIX, apiV1Routes);

  // 7. 404 & centralized error handler (MUST come last!)
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
