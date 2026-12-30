'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { env } = require('../config/env');
const { getLocalDateString, formatLocalTime } = require('../utils/timezone');
const { pingSqlite } = require('../db/sqlite');
const { pingMongo } = require('../db/mongo');

/**
 * GET /api/v1/health
 * Confirms the HTTP server is alive and reports current timezone + live DB statuses.
 */
const getHealthStatus = asyncHandler(async (_req, res) => {
  const now = new Date();
  const [sqliteOk, mongoOk] = await Promise.all([pingSqlite(), pingMongo()]);

  return sendSuccess(res, {
    statusCode: 200,
    message: 'MediQueue API is healthy',
    data: {
      service: 'MediQueue Backend',
      environment: env.NODE_ENV,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      nodeVersion: process.version,
      timezone: env.DEFAULT_TIMEZONE,
      timestampUtc: now.toISOString(),
      localDate: getLocalDateString(now, env.DEFAULT_TIMEZONE),
      localTime: formatLocalTime(now, env.DEFAULT_TIMEZONE),
      databases: {
        sqlite: sqliteOk ? 'connected' : 'not_connected',
        mongodb: mongoOk ? 'connected' : 'not_connected',
      },
    },
  });
});

module.exports = {
  getHealthStatus,
};
