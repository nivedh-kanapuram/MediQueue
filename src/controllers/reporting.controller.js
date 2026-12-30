'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const reportingService = require('../services/reporting.service');

const createSlaTarget = asyncHandler(async (req, res) => {
  const target = await reportingService.createSlaTarget(req.validated.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Department SLA target created',
    data: target,
  });
});

const listSlaTargets = asyncHandler(async (req, res) => {
  const targets = await reportingService.listSlaTargets(req.validated.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Department SLA targets retrieved',
    data: targets,
    meta: { count: targets.length },
  });
});

const getSlaTargetById = asyncHandler(async (req, res) => {
  const target = await reportingService.getSlaTargetById(req.validated.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Department SLA target retrieved',
    data: target,
  });
});

const updateSlaTarget = asyncHandler(async (req, res) => {
  const target = await reportingService.updateSlaTarget(
    req.validated.params.id,
    req.validated.body
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Department SLA target updated',
    data: target,
  });
});

const deleteSlaTarget = asyncHandler(async (req, res) => {
  await reportingService.deleteSlaTarget(req.validated.params.id);
  return res.status(204).send();
});

const upsertDailyMetric = asyncHandler(async (req, res) => {
  const metric = await reportingService.upsertDailyMetric(req.validated.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Daily department metric saved',
    data: metric,
  });
});

const getDepartmentPerformanceReport = asyncHandler(async (req, res) => {
  const { rows, summary } = await reportingService.getDepartmentPerformanceReport(
    req.validated.query
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Department SLA performance report generated',
    data: rows,
    meta: summary,
  });
});

const syncDailyMetrics = asyncHandler(async (req, res) => {
  const result = await reportingService.syncDailyMetricsFromMongo(
    req.validated.body ? req.validated.body.date : undefined,
    req.user,
    { requestId: req.requestId, ipAddress: req.ip }
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Daily metrics synchronized from MongoDB to SQLite',
    data: result,
  });
});

const getDashboardStats = asyncHandler(async (_req, res) => {
  const stats = await reportingService.getAdminDashboardStats();
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Admin dashboard statistics retrieved',
    data: stats,
  });
});

const exportPerformanceCsv = asyncHandler(async (req, res) => {
  await reportingService.exportDepartmentPerformanceCsv(
    req.validated.query,
    req.user,
    res,
    { requestId: req.requestId, ipAddress: req.ip }
  );
});

const listReportExports = asyncHandler(async (req, res) => {
  const exportsList = await reportingService.listReportExports(req.validated.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Report exports retrieved',
    data: exportsList,
    meta: { count: exportsList.length },
  });
});

module.exports = {
  createSlaTarget,
  listSlaTargets,
  getSlaTargetById,
  updateSlaTarget,
  deleteSlaTarget,
  upsertDailyMetric,
  getDepartmentPerformanceReport,
  syncDailyMetrics,
  getDashboardStats,
  exportPerformanceCsv,
  listReportExports,
};
