'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const bcrypt = require('bcrypt');

process.env.NODE_ENV = 'test';

const createApp = require('../src/app');
const { connectMongo, closeMongo, syncModelIndexes } = require('../src/db/mongo');
const { connectSqlite, runMigrations, closeSqlite, dbAll } = require('../src/db/sqlite');
const models = require('../src/models');
const { signAccessToken } = require('../src/utils/jwt');
const { getLocalDateString } = require('../src/utils/timezone');
const { env } = require('../src/config/env');
const { sanitizeMetadata } = require('../src/utils/audit');
const { EXPORT_DIR, safeDeleteFile } = require('../src/utils/fileHelper');

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dayOfWeekOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

describe('Phase 8 — Notifications, Audit Logs, Mongo→SQLite Sync, Dashboard & CSV Export', () => {
  const runId = crypto.randomBytes(3).toString('hex').toUpperCase();
  const deptCode = `R${runId}`.slice(0, 10);
  const queueDate = addDays(getLocalDateString(new Date(), env.DEFAULT_TIMEZONE), 5);
  const dow = dayOfWeekOf(queueDate);

  let server;
  let baseUrl;
  let adminToken;
  let deptId;
  let docId;
  let docToken;
  let p1Token;
  let p1UserId;
  let p2Token;
  let firstNotificationId;
  let initialExports = new Set();

  const createdUserIds = [];
  const createdDeptIds = [];
  const createdDoctorIds = [];
  const createdPatientIds = [];

  before(async () => {
    await connectMongo();
    await syncModelIndexes(models);
    await connectSqlite(':memory:');
    await runMigrations();

    await fs.mkdir(EXPORT_DIR, { recursive: true });
    initialExports = new Set(await fs.readdir(EXPORT_DIR));

    const hash = await bcrypt.hash('TestPass123', 8);
    const admin = await models.User.create({
      fullName: `P8 Admin ${runId}`,
      email: `p8_admin_${runId.toLowerCase()}@mediqueue.test`,
      passwordHash: hash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(admin._id);
    adminToken = signAccessToken(admin);

    const dept = await models.Department.create({
      code: deptCode,
      name: `Reporting Dept ${runId}`,
      isActive: true,
    });
    deptId = dept._id;
    createdDeptIds.push(deptId);

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    // Matching SQLite SLA target
    const slaRes = await fetch(`${baseUrl}/reports/sla-targets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        departmentCode: deptCode,
        departmentName: `Reporting Dept ${runId}`,
        maxWaitMinutes: 20,
        maxDailyLoad: 10,
        escalationNoShowRatePct: 20,
      }),
    });
    assert.equal(slaRes.status, 201);

    // Create doctor & 2 patients
    const docEmail = `p8_doc_${runId.toLowerCase()}@mediqueue.test`;
    const docRes = await fetch(`${baseUrl}/doctors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        fullName: `Dr. Report ${runId}`,
        email: docEmail,
        password: 'Password123',
        departmentId: String(deptId),
        specialization: 'General',
        consultationFee: 500,
        avgConsultationMinutes: 15,
        maxDailyPatients: 10,
        weeklySchedule: [{ dayOfWeek: dow, startTime: '09:00', endTime: '12:00', slotDurationMinutes: 15 }],
      }),
    });
    const docBody = await docRes.json();
    docId = docBody.data.id;
    createdDoctorIds.push(docId);
    createdUserIds.push(docBody.data.user.id);

    docToken = (
      await (
        await fetch(`${baseUrl}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: docEmail, password: 'Password123' }),
        })
      ).json()
    ).data.accessToken;

    const p1Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: `P8 Patient1 ${runId}`,
        email: `p8_p1_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
      }),
    });
    const p1Body = await p1Res.json();
    p1UserId = p1Body.data.user.id;
    p1Token = p1Body.data.accessToken;
    createdUserIds.push(p1UserId);
    createdPatientIds.push(p1Body.data.patient.id);

    const p2Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: `P8 Patient2 ${runId}`,
        email: `p8_p2_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
      }),
    });
    const p2Body = await p2Res.json();
    p2Token = p2Body.data.accessToken;
    createdUserIds.push(p2Body.data.user.id);
    createdPatientIds.push(p2Body.data.patient.id);

    // Book & complete 1 appointment so real notifications, audit logs, and Mongo metrics exist
    const appt = await (
      await fetch(`${baseUrl}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
        body: JSON.stringify({ doctorId: docId, queueDate, startTime: '09:00', reason: 'Sync check' }),
      })
    ).json();
    const called = await (
      await fetch(`${baseUrl}/queues/doctor/${docId}/call-next`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${docToken}` },
        body: JSON.stringify({ date: queueDate }),
      })
    ).json();
    const completedRes = await fetch(`${baseUrl}/queues/${called.data.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${docToken}` },
      body: JSON.stringify({ status: 'completed', notes: 'Done' }),
    });
    assert.equal(completedRes.status, 200);
    assert.ok(appt.data.id);
  });

  after(async () => {
    const nowExports = await fs.readdir(EXPORT_DIR).catch(() => []);
    for (const file of nowExports) {
      if (!initialExports.has(file)) {
        await safeDeleteFile(path.join(EXPORT_DIR, file));
      }
    }

    await models.Notification.deleteMany({ userId: { $in: createdUserIds } });
    await models.AuditLog.deleteMany({ actorUserId: { $in: createdUserIds } });
    await models.Queue.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.QueueCounter.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.Appointment.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.Doctor.deleteMany({ _id: { $in: createdDoctorIds } });
    await models.Patient.deleteMany({ _id: { $in: createdPatientIds } });
    await models.Department.deleteMany({ _id: { $in: createdDeptIds } });
    await models.User.deleteMany({ _id: { $in: createdUserIds } });
    if (server) await new Promise((resolve) => server.close(resolve));
    await closeSqlite();
    await closeMongo();
  });

  it('sanitizeMetadata redacts sensitive keys recursively', () => {
    const cleaned = sanitizeMetadata({
      email: 'a@b.com',
      password: 'plain',
      nested: { accessToken: 'secret-jwt', safeField: 42 },
    });
    assert.equal(cleaned.email, 'a@b.com');
    assert.equal(cleaned.password, '[REDACTED]');
    assert.equal(cleaned.nested.accessToken, '[REDACTED]');
    assert.equal(cleaned.nested.safeField, 42);
  });

  it('Notifications: lists unread notifications, blocks cross-user IDOR (403), marks one & all read', async () => {
    const listRes = await fetch(`${baseUrl}/notifications/me?isRead=false`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.ok(listBody.data.length >= 3); // booked + called + completed
    assert.ok(listBody.meta.unreadCount >= 3);
    firstNotificationId = listBody.data[0].id;

    // Patient 2 cannot mark Patient 1's notification read (IDOR -> 403)
    const idorRes = await fetch(`${baseUrl}/notifications/${firstNotificationId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${p2Token}` },
    });
    assert.equal(idorRes.status, 403);

    // Patient 1 marks single notification read
    const readOne = await fetch(`${baseUrl}/notifications/${firstNotificationId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    const readOneBody = await readOne.json();
    assert.equal(readOne.status, 200);
    assert.equal(readOneBody.data.isRead, true);
    assert.ok(readOneBody.data.readAt);

    // Mark remaining unread read
    const readAll = await fetch(`${baseUrl}/notifications/read-all`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    const readAllBody = await readAll.json();
    assert.equal(readAll.status, 200);
    assert.ok(readAllBody.data.modifiedCount >= 1);

    const afterList = await (
      await fetch(`${baseUrl}/notifications/me`, {
        headers: { Authorization: `Bearer ${p1Token}` },
      })
    ).json();
    assert.equal(afterList.meta.unreadCount, 0);
  });

  it('Audit Logs: Admin-only access with filtering and pagination', async () => {
    // Non-admin blocked -> 403
    const patRes = await fetch(`${baseUrl}/audit-logs`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    assert.equal(patRes.status, 403);

    const docRes = await fetch(`${baseUrl}/audit-logs`, {
      headers: { Authorization: `Bearer ${docToken}` },
    });
    assert.equal(docRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/audit-logs?action=APPOINTMENT_BOOKED&actorUserId=${p1UserId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminBody = await adminRes.json();
    assert.equal(adminRes.status, 200);
    assert.equal(adminBody.data.length, 1);

    const getOne = await fetch(`${baseUrl}/audit-logs/${adminBody.data[0].id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(getOne.status, 200);
  });

  it('MongoDB -> SQLite daily sync is idempotent and feeds dashboard + streamed CSV export', async () => {
    // Run sync TWICE for same date — must stay 1 row in SQLite (no duplicates)
    const sync1 = await fetch(`${baseUrl}/reports/sync-daily`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ date: queueDate }),
    });
    const sync1Body = await sync1.json();
    assert.equal(sync1.status, 200);
    assert.ok(sync1Body.data.synced.some((s) => s.departmentCode === deptCode && s.completedCount === 1));

    const sync2 = await fetch(`${baseUrl}/reports/sync-daily`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ date: queueDate }),
    });
    assert.equal(sync2.status, 200);

    const rows = await dbAll('SELECT * FROM daily_department_metrics WHERE metric_date = ?', [queueDate]);
    assert.equal(rows.length, 1);

    // Admin Dashboard (blocked for non-admin)
    const nonAdminDash = await fetch(`${baseUrl}/reports/dashboard`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    assert.equal(nonAdminDash.status, 403);

    const dashRes = await fetch(`${baseUrl}/reports/dashboard`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const dashBody = await dashRes.json();
    assert.equal(dashRes.status, 200);
    assert.ok(dashBody.data.operations.activeDepartments >= 1);
    assert.ok(dashBody.data.reporting.totalRows >= 1);

    // Streamed CSV Export + SQLite report_exports catalog
    const exportRes = await fetch(`${baseUrl}/reports/export?departmentCode=${deptCode}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers.get('content-type'), /text\/csv/);
    const csvText = await exportRes.text();
    assert.match(csvText, /Date,Department Code,Department Name/);
    assert.match(csvText, new RegExp(deptCode));

    const catalogRes = await fetch(`${baseUrl}/reports/exports`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const catalogBody = await catalogRes.json();
    assert.equal(catalogRes.status, 200);
    assert.equal(catalogBody.data.length, 1);
    assert.equal(catalogBody.data[0].rowCount, 1);
  });
});
