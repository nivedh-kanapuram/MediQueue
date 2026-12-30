'use strict';

const { dbRun, dbGet, dbAll } = require('../db/sqlite');

/**
 * Allowlist mapping API sort keys -> safe SQL column names.
 * Prevents SQL injection in ORDER BY (since placeholders cannot bind column names).
 */
const SLA_SORT_COLUMNS = Object.freeze({
  departmentCode: 'department_code',
  departmentName: 'department_name',
  maxWaitMinutes: 'max_wait_minutes',
  maxDailyLoad: 'max_daily_load',
  createdAt: 'created_at',
});

async function createSlaTarget({
  departmentCode,
  departmentName,
  maxWaitMinutes,
  maxDailyLoad,
  escalationNoShowRatePct,
  isActive = true,
}) {
  const now = new Date().toISOString();
  const result = await dbRun(
    `INSERT INTO department_sla_targets (
       department_code,
       department_name,
       max_wait_minutes,
       max_daily_load,
       escalation_no_show_rate_pct,
       is_active,
       created_at,
       updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      departmentCode,
      departmentName,
      maxWaitMinutes,
      maxDailyLoad,
      escalationNoShowRatePct,
      isActive ? 1 : 0,
      now,
      now,
    ]
  );

  return getSlaTargetById(result.lastID);
}

async function listSlaTargets({ activeOnly, search, sortBy = 'departmentName', order = 'asc' } = {}) {
  const conditions = [];
  const params = [];

  if (activeOnly === true) {
    conditions.push('is_active = 1');
  }

  if (search) {
    conditions.push('(LOWER(department_code) LIKE ? OR LOWER(department_name) LIKE ?)');
    const pattern = `%${search.toLowerCase()}%`;
    params.push(pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safeColumn = SLA_SORT_COLUMNS[sortBy] || 'department_name';
  const safeOrder = order === 'desc' ? 'DESC' : 'ASC';

  return dbAll(
    `SELECT * FROM department_sla_targets
     ${whereClause}
     ORDER BY ${safeColumn} ${safeOrder}`,
    params
  );
}

async function getSlaTargetById(id) {
  return dbGet('SELECT * FROM department_sla_targets WHERE id = ?', [id]);
}

async function getSlaTargetByCode(departmentCode) {
  return dbGet(
    'SELECT * FROM department_sla_targets WHERE department_code = ?',
    [departmentCode]
  );
}

async function updateSlaTarget(id, updates) {
  const columnMap = {
    departmentCode: 'department_code',
    departmentName: 'department_name',
    maxWaitMinutes: 'max_wait_minutes',
    maxDailyLoad: 'max_daily_load',
    escalationNoShowRatePct: 'escalation_no_show_rate_pct',
    isActive: 'is_active',
  };

  const setClauses = [];
  const params = [];

  for (const [key, value] of Object.entries(updates)) {
    const column = columnMap[key];
    if (!column || value === undefined) {
      continue;
    }
    setClauses.push(`${column} = ?`);
    params.push(key === 'isActive' ? (value ? 1 : 0) : value);
  }

  setClauses.push('updated_at = ?');
  params.push(new Date().toISOString());
  params.push(id);

  const result = await dbRun(
    `UPDATE department_sla_targets
     SET ${setClauses.join(', ')}
     WHERE id = ?`,
    params
  );

  if (result.changes === 0) {
    return null;
  }

  return getSlaTargetById(id);
}

async function deleteSlaTarget(id) {
  return dbRun('DELETE FROM department_sla_targets WHERE id = ?', [id]);
}

/**
 * Idempotent upsert for daily aggregated department KPIs.
 * Re-syncing the same (department_id, metric_date) cleanly updates existing totals.
 */
async function upsertDailyMetric({
  departmentId,
  metricDate,
  totalBooked,
  completedCount,
  cancelledCount,
  missedCount,
  avgWaitMinutes,
  avgConsultMinutes,
}) {
  const syncedAt = new Date().toISOString();

  await dbRun(
    `INSERT INTO daily_department_metrics (
       department_id,
       metric_date,
       total_booked,
       completed_count,
       cancelled_count,
       missed_count,
       avg_wait_minutes,
       avg_consult_minutes,
       synced_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(department_id, metric_date) DO UPDATE SET
       total_booked = excluded.total_booked,
       completed_count = excluded.completed_count,
       cancelled_count = excluded.cancelled_count,
       missed_count = excluded.missed_count,
       avg_wait_minutes = excluded.avg_wait_minutes,
       avg_consult_minutes = excluded.avg_consult_minutes,
       synced_at = excluded.synced_at`,
    [
      departmentId,
      metricDate,
      totalBooked,
      completedCount,
      cancelledCount,
      missedCount,
      avgWaitMinutes,
      avgConsultMinutes,
      syncedAt,
    ]
  );

  return dbGet(
    `SELECT * FROM daily_department_metrics
     WHERE department_id = ? AND metric_date = ?`,
    [departmentId, metricDate]
  );
}

/**
 * Multi-table INNER JOIN comparing daily KPIs against departmental SLA targets.
 * Demonstrates relational JOINs, calculated SQL expressions, and parameterized filters.
 */
async function getDepartmentPerformanceReport({
  departmentCode,
  dateFrom,
  dateTo,
  breachOnly = false,
} = {}) {
  const conditions = [];
  const params = [];

  if (departmentCode) {
    conditions.push('t.department_code = ?');
    params.push(departmentCode);
  }
  if (dateFrom) {
    conditions.push('m.metric_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('m.metric_date <= ?');
    params.push(dateTo);
  }
  if (breachOnly) {
    conditions.push(
      `(m.avg_wait_minutes > t.max_wait_minutes
        OR m.total_booked > t.max_daily_load
        OR (CASE WHEN m.total_booked > 0
                 THEN ROUND((m.missed_count * 100.0) / m.total_booked, 2)
                 ELSE 0 END) > t.escalation_no_show_rate_pct)`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  return dbAll(
    `SELECT
       m.metric_date,
       t.department_code,
       t.department_name,
       m.total_booked,
       m.completed_count,
       m.cancelled_count,
       m.missed_count,
       m.avg_wait_minutes,
       m.avg_consult_minutes,
       t.max_wait_minutes,
       t.max_daily_load,
       t.escalation_no_show_rate_pct,
       CASE WHEN m.total_booked > 0
            THEN ROUND((m.completed_count * 100.0) / m.total_booked, 2)
            ELSE 0 END AS completion_rate_pct,
       CASE WHEN m.total_booked > 0
            THEN ROUND((m.missed_count * 100.0) / m.total_booked, 2)
            ELSE 0 END AS no_show_rate_pct,
       CASE WHEN m.avg_wait_minutes > t.max_wait_minutes THEN 1 ELSE 0 END AS wait_sla_breached,
       CASE WHEN m.total_booked > t.max_daily_load THEN 1 ELSE 0 END AS load_sla_breached,
       CASE WHEN (CASE WHEN m.total_booked > 0
                       THEN ROUND((m.missed_count * 100.0) / m.total_booked, 2)
                       ELSE 0 END) > t.escalation_no_show_rate_pct
            THEN 1 ELSE 0 END AS no_show_sla_breached,
       m.synced_at
     FROM daily_department_metrics m
     INNER JOIN department_sla_targets t ON m.department_id = t.id
     ${whereClause}
     ORDER BY m.metric_date DESC, t.department_name ASC`,
    params
  );
}

async function createReportExport({
  reportType,
  departmentId = null,
  dateFrom,
  dateTo,
  fileName,
  filePath,
  rowCount = 0,
  requestedBy,
}) {
  const now = new Date().toISOString();
  const result = await dbRun(
    `INSERT INTO report_exports (
       report_type,
       department_id,
       date_from,
       date_to,
       file_name,
       file_path,
       row_count,
       requested_by,
       created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      reportType,
      departmentId,
      dateFrom,
      dateTo,
      fileName,
      filePath,
      rowCount,
      requestedBy,
      now,
    ]
  );

  return dbGet('SELECT * FROM report_exports WHERE id = ?', [result.lastID]);
}

async function listReportExports({ reportType, limit = 20 } = {}) {
  const conditions = [];
  const params = [];

  if (reportType) {
    conditions.push('e.report_type = ?');
    params.push(reportType);
  }
  params.push(limit);

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  return dbAll(
    `SELECT e.*, t.department_code, t.department_name
     FROM report_exports e
     LEFT JOIN department_sla_targets t ON e.department_id = t.id
     ${whereClause}
     ORDER BY e.created_at DESC
     LIMIT ?`,
    params
  );
}

module.exports = {
  createSlaTarget,
  listSlaTargets,
  getSlaTargetById,
  getSlaTargetByCode,
  updateSlaTarget,
  deleteSlaTarget,
  upsertDailyMetric,
  getDepartmentPerformanceReport,
  createReportExport,
  listReportExports,
};
