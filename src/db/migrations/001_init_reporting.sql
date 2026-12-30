-- =============================================================================
-- MediQueue SQLite Reporting Database - Initial Schema
-- Independent relational subsystem for departmental SLA governance,
-- daily aggregated KPIs, and generated report export metadata.
-- Does NOT duplicate live operational patient or appointment records.
-- =============================================================================

CREATE TABLE IF NOT EXISTS department_sla_targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department_code TEXT NOT NULL UNIQUE,
  department_name TEXT NOT NULL,
  max_wait_minutes INTEGER NOT NULL CHECK (max_wait_minutes BETWEEN 5 AND 240),
  max_daily_load INTEGER NOT NULL CHECK (max_daily_load BETWEEN 1 AND 500),
  escalation_no_show_rate_pct REAL NOT NULL DEFAULT 20.0
    CHECK (escalation_no_show_rate_pct BETWEEN 0 AND 100),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_department_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department_id INTEGER NOT NULL,
  metric_date TEXT NOT NULL,
  total_booked INTEGER NOT NULL DEFAULT 0 CHECK (total_booked >= 0),
  completed_count INTEGER NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  cancelled_count INTEGER NOT NULL DEFAULT 0 CHECK (cancelled_count >= 0),
  missed_count INTEGER NOT NULL DEFAULT 0 CHECK (missed_count >= 0),
  avg_wait_minutes REAL NOT NULL DEFAULT 0 CHECK (avg_wait_minutes >= 0),
  avg_consult_minutes REAL NOT NULL DEFAULT 0 CHECK (avg_consult_minutes >= 0),
  synced_at TEXT NOT NULL,
  UNIQUE (department_id, metric_date),
  CHECK (completed_count + cancelled_count + missed_count <= total_booked),
  FOREIGN KEY (department_id) REFERENCES department_sla_targets(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS report_exports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_type TEXT NOT NULL
    CHECK (report_type IN ('department_performance', 'sla_breaches', 'daily_summary')),
  department_id INTEGER,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  file_name TEXT NOT NULL UNIQUE,
  file_path TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  requested_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (date_to >= date_from),
  FOREIGN KEY (department_id) REFERENCES department_sla_targets(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_metrics_date
  ON daily_department_metrics(metric_date);

CREATE INDEX IF NOT EXISTS idx_metrics_dept_date
  ON daily_department_metrics(department_id, metric_date);

CREATE INDEX IF NOT EXISTS idx_exports_created
  ON report_exports(created_at);
