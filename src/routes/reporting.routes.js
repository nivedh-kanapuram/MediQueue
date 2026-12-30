'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const reportingController = require('../controllers/reporting.controller');
const {
  createSlaTargetSchema,
  updateSlaTargetSchema,
  slaTargetIdParamSchema,
  listSlaTargetsQuerySchema,
  upsertDailyMetricSchema,
  performanceReportQuerySchema,
  syncDailyMetricsSchema,
  listReportExportsQuerySchema,
} = require('../validators/reporting.validator');

const router = express.Router();

// Protect all departmental reporting endpoints: Admin only
router.use(authenticate, authorizeRoles(ROLES.ADMIN));

// Admin dashboard stats (MongoDB + SQLite combined)
router.get('/dashboard', reportingController.getDashboardStats);

// Department SLA Targets CRUD (SQLite)
router.post('/sla-targets', validate(createSlaTargetSchema), reportingController.createSlaTarget);
router.get('/sla-targets', validate(listSlaTargetsQuerySchema), reportingController.listSlaTargets);
router.get('/sla-targets/:id', validate(slaTargetIdParamSchema), reportingController.getSlaTargetById);
router.patch('/sla-targets/:id', validate(updateSlaTargetSchema), reportingController.updateSlaTarget);
router.delete('/sla-targets/:id', validate(slaTargetIdParamSchema), reportingController.deleteSlaTarget);

// Daily Department Metrics (manual upsert + MongoDB -> SQLite aggregation sync)
router.post('/daily-metrics', validate(upsertDailyMetricSchema), reportingController.upsertDailyMetric);
router.post('/sync-daily', validate(syncDailyMetricsSchema), reportingController.syncDailyMetrics);

// Multi-table SQL JOIN Compliance Report & CSV Stream Export
router.get(
  '/department-performance',
  validate(performanceReportQuerySchema),
  reportingController.getDepartmentPerformanceReport
);
router.get(
  '/export',
  validate(performanceReportQuerySchema),
  reportingController.exportPerformanceCsv
);
router.get(
  '/exports',
  validate(listReportExportsQuerySchema),
  reportingController.listReportExports
);

module.exports = router;
