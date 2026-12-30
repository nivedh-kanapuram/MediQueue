'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { getNativeDbDiagnostics } = require('../db/mongo');

/**
 * GET /api/v1/diagnostics/db-stats (Admin only)
 * Demonstrates the NATIVE MongoDB driver API reusing Mongoose's single connection.
 */
const getDbStats = asyncHandler(async (_req, res) => {
  const stats = await getNativeDbDiagnostics();
  return sendSuccess(res, {
    statusCode: 200,
    message: 'MongoDB native driver diagnostics retrieved',
    data: stats,
  });
});

module.exports = {
  getDbStats,
};
