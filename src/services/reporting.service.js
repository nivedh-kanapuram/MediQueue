'use strict';

const crypto = require('crypto');
const path = require('path');
const AppError = require('../utils/AppError');
const { ERROR_CODES, APPOINTMENT_STATUS, QUEUE_STATUS } = require('../config/constants');
const { env } = require('../config/env');
const { getLocalDateString } = require('../utils/timezone');
const { EXPORT_DIR, ensureDir } = require('../utils/fileHelper');
const { writeCsvToFile, streamFileToResponse } = require('../streams/csvTransform');
const { writeAuditLog } = require('../utils/audit');
const { withTransaction } = require('../db/sqlite');
const reportingRepo = require('../repositories/reporting.repository');
const {
  Department,
  Doctor,
  Patient,
  Appointment,
  Queue,
  MedicalRecord,
  Notification,
} = require('../models');

function formatSlaTarget(row) {
  if (!row) return null;
  return {
    id: row.id,
    departmentCode: row.department_code,
    departmentName: row.department_name,
    maxWaitMinutes: row.max_wait_minutes,
    maxDailyLoad: row.max_daily_load,
    escalationNoShowRatePct: row.escalation_no_show_rate_pct,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatDailyMetric(row, departmentCode) {
  return {
    id: row.id,
    departmentId: row.department_id,
    departmentCode,
    metricDate: row.metric_date,
    totalBooked: row.total_booked,
    completedCount: row.completed_count,
    cancelledCount: row.cancelled_count,
    missedCount: row.missed_count,
    avgWaitMinutes: row.avg_wait_minutes,
    avgConsultMinutes: row.avg_consult_minutes,
    syncedAt: row.synced_at,
  };
}

function formatPerformanceRow(row) {
  const waitBreached = row.wait_sla_breached === 1;
  const loadBreached = row.load_sla_breached === 1;
  const noShowBreached = row.no_show_sla_breached === 1;
  const isBreached = waitBreached || loadBreached || noShowBreached;

  return {
    metricDate: row.metric_date,
    departmentCode: row.department_code,
    departmentName: row.department_name,
    metrics: {
      totalBooked: row.total_booked,
      completedCount: row.completed_count,
      cancelledCount: row.cancelled_count,
      missedCount: row.missed_count,
      avgWaitMinutes: row.avg_wait_minutes,
      avgConsultMinutes: row.avg_consult_minutes,
      completionRatePct: row.completion_rate_pct,
      noShowRatePct: row.no_show_rate_pct,
    },
    targets: {
      maxWaitMinutes: row.max_wait_minutes,
      maxDailyLoad: row.max_daily_load,
      escalationNoShowRatePct: row.escalation_no_show_rate_pct,
    },
    sla: {
      status: isBreached ? 'BREACH' : 'COMPLIANT',
      waitBreached,
      loadBreached,
      noShowBreached,
    },
    syncedAt: row.synced_at,
  };
}

function mapSqliteError(err, contextMessage) {
  if (err && err.code === 'SQLITE_CONSTRAINT') {
    if (String(err.message).includes('UNIQUE')) {
      return new AppError(
        `${contextMessage}: duplicate value violates UNIQUE constraint`,
        409,
        ERROR_CODES.CONFLICT
      );
    }
    if (String(err.message).includes('FOREIGN KEY')) {
      return new AppError(
        `${contextMessage}: record is referenced by historical metrics`,
        409,
        ERROR_CODES.CONFLICT
      );
    }
    if (String(err.message).includes('CHECK')) {
      return new AppError(
        `${contextMessage}: value violates relational CHECK constraint`,
        422,
        ERROR_CODES.VALIDATION_ERROR
      );
    }
  }
  return err;
}

async function createSlaTarget(payload) {
  try {
    const row = await reportingRepo.createSlaTarget(payload);
    return formatSlaTarget(row);
  } catch (err) {
    throw mapSqliteError(err, `SLA target "${payload.departmentCode}"`);
  }
}

async function listSlaTargets(filters) {
  const rows = await reportingRepo.listSlaTargets(filters);
  return rows.map(formatSlaTarget);
}

async function getSlaTargetById(id) {
  const row = await reportingRepo.getSlaTargetById(id);
  if (!row) {
    throw new AppError(`SLA target with id ${id} not found`, 404, ERROR_CODES.NOT_FOUND);
  }
  return formatSlaTarget(row);
}

async function updateSlaTarget(id, updates) {
  try {
    const row = await reportingRepo.updateSlaTarget(id, updates);
    if (!row) {
      throw new AppError(`SLA target with id ${id} not found`, 404, ERROR_CODES.NOT_FOUND);
    }
    return formatSlaTarget(row);
  } catch (err) {
    throw mapSqliteError(err, `SLA target id ${id}`);
  }
}

async function deleteSlaTarget(id) {
  try {
    const result = await reportingRepo.deleteSlaTarget(id);
    if (result.changes === 0) {
      throw new AppError(`SLA target with id ${id} not found`, 404, ERROR_CODES.NOT_FOUND);
    }
    return true;
  } catch (err) {
    throw mapSqliteError(err, `Cannot delete SLA target id ${id}`);
  }
}

async function upsertDailyMetric(payload) {
  const target = await reportingRepo.getSlaTargetByCode(payload.departmentCode);
  if (!target) {
    throw new AppError(
      `SLA target for department "${payload.departmentCode}" not found. Create it first.`,
      404,
      ERROR_CODES.NOT_FOUND
    );
  }

  try {
    const row = await reportingRepo.upsertDailyMetric({
      departmentId: target.id,
      metricDate: payload.metricDate,
      totalBooked: payload.totalBooked,
      completedCount: payload.completedCount,
      cancelledCount: payload.cancelledCount,
      missedCount: payload.missedCount,
      avgWaitMinutes: payload.avgWaitMinutes,
      avgConsultMinutes: payload.avgConsultMinutes,
    });
    return formatDailyMetric(row, target.department_code);
  } catch (err) {
    throw mapSqliteError(err, `Daily metric for "${payload.departmentCode}"`);
  }
}

async function getDepartmentPerformanceReport(filters) {
  const rows = await reportingRepo.getDepartmentPerformanceReport(filters);
  const formatted = rows.map(formatPerformanceRow);

  const summary = {
    totalRows: formatted.length,
    compliantRows: formatted.filter((r) => r.sla.status === 'COMPLIANT').length,
    breachedRows: formatted.filter((r) => r.sla.status === 'BREACH').length,
  };

  return { rows: formatted, summary };
}

/**
 * Aggregates daily operational metrics from MongoDB Atlas and upserts them
 * idempotently into SQLite `daily_department_metrics` inside a transaction.
 */
async function syncDailyMetricsFromMongo(dateInput, actor, meta = {}) {
  const metricDate = dateInput || getLocalDateString(new Date(), env.DEFAULT_TIMEZONE);

  const [apptStats, queueStats, departments] = await Promise.all([
    Appointment.aggregate([
      { $match: { queueDate: metricDate } },
      {
        $group: {
          _id: '$departmentId',
          totalBooked: { $sum: 1 },
          completedCount: {
            $sum: { $cond: [{ $eq: ['$status', APPOINTMENT_STATUS.COMPLETED] }, 1, 0] },
          },
          cancelledCount: {
            $sum: { $cond: [{ $eq: ['$status', APPOINTMENT_STATUS.CANCELLED] }, 1, 0] },
          },
          missedCount: {
            $sum: { $cond: [{ $eq: ['$status', APPOINTMENT_STATUS.MISSED] }, 1, 0] },
          },
        },
      },
    ]),
    Queue.aggregate([
      { $match: { queueDate: metricDate } },
      {
        $project: {
          departmentId: 1,
          waitMinutes: {
            $cond: [
              { $and: [{ $ne: ['$calledAt', null] }, { $ne: ['$startAt', null] }] },
              {
                $max: [
                  0,
                  { $divide: [{ $subtract: ['$calledAt', '$startAt'] }, 60000] },
                ],
              },
              null,
            ],
          },
          consultMinutes: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', QUEUE_STATUS.COMPLETED] },
                  { $ne: ['$completedAt', null] },
                  { $ne: ['$startedAt', null] },
                ],
              },
              {
                $max: [
                  0,
                  { $divide: [{ $subtract: ['$completedAt', '$startedAt'] }, 60000] },
                ],
              },
              null,
            ],
          },
        },
      },
      {
        $group: {
          _id: '$departmentId',
          avgWaitMinutes: { $avg: '$waitMinutes' },
          avgConsultMinutes: { $avg: '$consultMinutes' },
        },
      },
    ]),
    Department.find({}).select('_id code name').lean(),
  ]);

  const deptMap = new Map(departments.map((d) => [String(d._id), d]));
  const queueStatsMap = new Map(queueStats.map((q) => [String(q._id), q]));

  const synced = [];
  const skipped = [];

  await withTransaction(async () => {
    for (const row of apptStats) {
      const dept = deptMap.get(String(row._id));
      if (!dept) {
        skipped.push({ departmentId: String(row._id), reason: 'Department missing in MongoDB' });
        continue;
      }

      // Ensure matching SQLite SLA target exists (do not fabricate arbitrary SLA targets silently)
      const slaTarget = await reportingRepo.getSlaTargetByCode(dept.code);
      if (!slaTarget) {
        skipped.push({
          departmentCode: dept.code,
          reason: 'No matching SLA target in SQLite',
        });
        continue;
      }

      const qStat = queueStatsMap.get(String(row._id)) || {};
      const avgWait = Number((qStat.avgWaitMinutes || 0).toFixed(2));
      const avgConsult = Number((qStat.avgConsultMinutes || 0).toFixed(2));

      const saved = await reportingRepo.upsertDailyMetric({
        departmentId: slaTarget.id,
        metricDate,
        totalBooked: row.totalBooked,
        completedCount: row.completedCount,
        cancelledCount: row.cancelledCount,
        missedCount: row.missedCount,
        avgWaitMinutes: avgWait,
        avgConsultMinutes: avgConsult,
      });

      synced.push(formatDailyMetric(saved, dept.code));
    }
  });

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REPORT_DAILY_SYNC',
    resourceType: 'Reporting',
    resourceId: metricDate,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { metricDate, syncedCount: synced.length, skippedCount: skipped.length },
  });

  return { metricDate, syncedCount: synced.length, skippedCount: skipped.length, synced, skipped };
}

/**
 * Combined Admin dashboard statistics (live MongoDB operational counts + SQLite SLA summary).
 */
async function getAdminDashboardStats() {
  const today = getLocalDateString(new Date(), env.DEFAULT_TIMEZONE);

  const [
    totalDepartments,
    totalDoctors,
    totalPatients,
    todayAppointments,
    todayQueueStats,
    totalMedicalRecords,
    unreadNotifications,
    sqlitePerformance,
  ] = await Promise.all([
    Department.countDocuments({ isActive: true, deletedAt: null }),
    Doctor.countDocuments({ isActive: true, deletedAt: null }),
    Patient.countDocuments({ isActive: true, deletedAt: null }),
    Appointment.countDocuments({ queueDate: today }),
    Queue.aggregate([
      { $match: { queueDate: today } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    MedicalRecord.countDocuments({}),
    Notification.countDocuments({ isRead: false }),
    getDepartmentPerformanceReport({}),
  ]);

  const queueBreakdown = {
    waiting: 0,
    consulting: 0,
    completed: 0,
    missed: 0,
    cancelled: 0,
  };
  for (const row of todayQueueStats) {
    if (row._id in queueBreakdown) {
      queueBreakdown[row._id] = row.count;
    }
  }

  return {
    date: today,
    timezone: env.DEFAULT_TIMEZONE,
    operations: {
      activeDepartments: totalDepartments,
      activeDoctors: totalDoctors,
      activePatients: totalPatients,
      todayAppointments,
      todayQueueBreakdown: queueBreakdown,
      totalMedicalRecords,
      unreadNotifications,
    },
    reporting: sqlitePerformance.summary,
  };
}

/**
 * Exports JOINed SQLite department performance rows to CSV using:
 *  - Writable file stream + custom CsvTransformStream (persisted in storage/exports/)
 *  - Metadata recorded in SQLite `report_exports`
 *  - Streamed directly to HTTP response via Readable file stream + pipeline
 */
async function exportDepartmentPerformanceCsv(filters, actor, res, meta = {}) {
  const { rows } = await getDepartmentPerformanceReport(filters);

  await ensureDir(EXPORT_DIR);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `dept-performance-${stamp}-${crypto.randomBytes(3).toString('hex')}.csv`;
  const filePath = path.join(EXPORT_DIR, fileName);

  const columns = [
    { key: 'metricDate', label: 'Date' },
    { key: 'departmentCode', label: 'Department Code' },
    { key: 'departmentName', label: 'Department Name' },
    { key: 'totalBooked', label: 'Total Booked', value: (r) => r.metrics.totalBooked },
    { key: 'completedCount', label: 'Completed', value: (r) => r.metrics.completedCount },
    { key: 'cancelledCount', label: 'Cancelled', value: (r) => r.metrics.cancelledCount },
    { key: 'missedCount', label: 'Missed', value: (r) => r.metrics.missedCount },
    { key: 'avgWaitMinutes', label: 'Avg Wait (mins)', value: (r) => r.metrics.avgWaitMinutes },
    { key: 'avgConsultMinutes', label: 'Avg Consult (mins)', value: (r) => r.metrics.avgConsultMinutes },
    { key: 'completionRatePct', label: 'Completion Rate (%)', value: (r) => r.metrics.completionRatePct },
    { key: 'noShowRatePct', label: 'No-Show Rate (%)', value: (r) => r.metrics.noShowRatePct },
    { key: 'maxWaitMinutes', label: 'SLA Max Wait (mins)', value: (r) => r.targets.maxWaitMinutes },
    { key: 'slaStatus', label: 'SLA Status', value: (r) => r.sla.status },
  ];

  await writeCsvToFile(rows, columns, filePath);

  let departmentId = null;
  if (filters.departmentCode) {
    const target = await reportingRepo.getSlaTargetByCode(filters.departmentCode);
    if (target) departmentId = target.id;
  }

  const today = getLocalDateString(new Date(), env.DEFAULT_TIMEZONE);
  const exportMeta = await reportingRepo.createReportExport({
    reportType: filters.breachOnly ? 'sla_breaches' : 'department_performance',
    departmentId,
    dateFrom: filters.dateFrom || today,
    dateTo: filters.dateTo || today,
    fileName,
    filePath,
    rowCount: rows.length,
    requestedBy: actor.id,
  });

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'REPORT_EXPORTED',
    resourceType: 'ReportExport',
    resourceId: exportMeta.id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { fileName, rowCount: rows.length, breachOnly: Boolean(filters.breachOnly) },
  });

  await streamFileToResponse(filePath, res, {
    mimeType: 'text/csv; charset=utf-8',
    downloadName: fileName,
  });
}

async function listReportExports(query) {
  const rows = await reportingRepo.listReportExports(query);
  return rows.map((row) => ({
    id: row.id,
    reportType: row.report_type,
    departmentCode: row.department_code || null,
    departmentName: row.department_name || null,
    dateFrom: row.date_from,
    dateTo: row.date_to,
    fileName: row.file_name,
    rowCount: row.row_count,
    requestedBy: row.requested_by,
    createdAt: row.created_at,
  }));
}

module.exports = {
  createSlaTarget,
  listSlaTargets,
  getSlaTargetById,
  updateSlaTarget,
  deleteSlaTarget,
  upsertDailyMetric,
  getDepartmentPerformanceReport,
  syncDailyMetricsFromMongo,
  getAdminDashboardStats,
  exportDepartmentPerformanceCsv,
  listReportExports,
};
