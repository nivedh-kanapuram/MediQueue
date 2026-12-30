'use strict';

const { describe, it, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';

const createApp = require('../src/app');
const { User } = require('../src/models');
const { signAccessToken } = require('../src/utils/jwt');
const {
  connectSqlite,
  runMigrations,
  dbRun,
  dbGet,
  withTransaction,
  closeSqlite,
} = require('../src/db/sqlite');

describe('Phase 2 — SQLite Reporting Database, Constraints, CRUD & JOIN APIs', () => {
  let server;
  let baseUrl;
  let cardiologyId;
  let pediatricsId;
  let adminHeaders;
  let patientHeaders;

  before(async () => {
    await connectSqlite(':memory:');
    await runMigrations();

    // Stub User.findById in unit suite so SQLite tests stay fast & isolated from Atlas
    const fakeAdmin = {
      _id: '507f1f77bcf86cd799439011',
      role: 'admin',
      email: 'admin@test.local',
      fullName: 'Test Admin',
      isActive: true,
      deletedAt: null,
      tokenVersion: 0,
    };
    const fakePatient = {
      _id: '507f1f77bcf86cd799439022',
      role: 'patient',
      email: 'patient@test.local',
      fullName: 'Test Patient',
      isActive: true,
      deletedAt: null,
      tokenVersion: 0,
    };
    mock.method(User, 'findById', async (id) => {
      if (String(id) === fakeAdmin._id) return fakeAdmin;
      if (String(id) === fakePatient._id) return fakePatient;
      return null;
    });
    const { Patient } = require('../src/models');
    mock.method(Patient, 'findOne', () => ({
      select: () => ({ lean: async () => ({ _id: '507f1f77bcf86cd799439033' }) }),
    }));

    adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${signAccessToken(fakeAdmin)}`,
    };
    patientHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${signAccessToken(fakePatient)}`,
    };

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  after(async () => {
    mock.restoreAll();
    await new Promise((resolve) => server.close(resolve));
    await closeSqlite();
  });

  it('GET /health reports SQLite as connected', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.databases.sqlite, 'connected');
  });

  it('protects /reports/* (401 without JWT, 403 for non-admin)', async () => {
    const unauth = await fetch(`${baseUrl}/reports/sla-targets`);
    assert.equal(unauth.status, 401);

    const nonAdmin = await fetch(`${baseUrl}/reports/sla-targets`, { headers: patientHeaders });
    assert.equal(nonAdmin.status, 403);
  });

  it('enforces PRAGMA foreign_keys = ON and CHECK constraints at DB level', async () => {
    const fkPragma = await dbGet('PRAGMA foreign_keys');
    assert.equal(fkPragma.foreign_keys, 1);

    await assert.rejects(
      () =>
        dbRun(
          `INSERT INTO department_sla_targets
             (department_code, department_name, max_wait_minutes, max_daily_load, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          ['BAD', 'Bad Dept', 2, 10, new Date().toISOString(), new Date().toISOString()]
        ),
      /CHECK constraint failed/
    );

    await assert.rejects(
      () =>
        dbRun(
          `INSERT INTO daily_department_metrics
             (department_id, metric_date, total_booked, completed_count, cancelled_count, missed_count, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [9999, '2026-12-22', 5, 3, 1, 0, new Date().toISOString()]
        ),
      /FOREIGN KEY constraint failed/
    );
  });

  it('creates SLA targets and rejects duplicate departmentCode with 409', async () => {
    const res1 = await fetch(`${baseUrl}/reports/sla-targets`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'card',
        departmentName: 'Cardiology',
        maxWaitMinutes: 25,
        maxDailyLoad: 30,
        escalationNoShowRatePct: 15,
      }),
    });
    const body1 = await res1.json();
    assert.equal(res1.status, 201);
    assert.equal(body1.data.departmentCode, 'CARD');
    cardiologyId = body1.data.id;

    const res2 = await fetch(`${baseUrl}/reports/sla-targets`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'PED',
        departmentName: 'Pediatrics',
        maxWaitMinutes: 20,
        maxDailyLoad: 40,
        escalationNoShowRatePct: 20,
      }),
    });
    const body2 = await res2.json();
    assert.equal(res2.status, 201);
    pediatricsId = body2.data.id;

    const dupRes = await fetch(`${baseUrl}/reports/sla-targets`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'CARD',
        departmentName: 'Cardiology Duplicate',
        maxWaitMinutes: 30,
        maxDailyLoad: 20,
      }),
    });
    assert.equal(dupRes.status, 409);
  });

  it('lists SLA targets with search/sort and resists SQL injection', async () => {
    const listRes = await fetch(`${baseUrl}/reports/sla-targets?sortBy=maxWaitMinutes&order=asc`, {
      headers: adminHeaders,
    });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.length, 2);
    assert.equal(listBody.data[0].departmentCode, 'PED');

    const sqliRes = await fetch(
      `${baseUrl}/reports/sla-targets?search=${encodeURIComponent("' OR '1'='1")}`,
      { headers: adminHeaders }
    );
    const sqliBody = await sqliRes.json();
    assert.equal(sqliRes.status, 200);
    assert.equal(sqliBody.data.length, 0);
  });

  it('updates SLA target with PATCH and rejects empty PATCH with 422', async () => {
    const patchRes = await fetch(`${baseUrl}/reports/sla-targets/${cardiologyId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ maxWaitMinutes: 30 }),
    });
    const patchBody = await patchRes.json();
    assert.equal(patchRes.status, 200);
    assert.equal(patchBody.data.maxWaitMinutes, 30);

    const emptyRes = await fetch(`${baseUrl}/reports/sla-targets/${cardiologyId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(emptyRes.status, 422);
  });

  it('upserts daily metrics idempotently and enforces sum CHECK via Zod', async () => {
    const badRes = await fetch(`${baseUrl}/reports/daily-metrics`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'CARD',
        metricDate: '2026-12-22',
        totalBooked: 10,
        completedCount: 8,
        cancelledCount: 2,
        missedCount: 2,
        avgWaitMinutes: 18,
        avgConsultMinutes: 12,
      }),
    });
    assert.equal(badRes.status, 422);

    const cardRes = await fetch(`${baseUrl}/reports/daily-metrics`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'CARD',
        metricDate: '2026-12-22',
        totalBooked: 35,
        completedCount: 24,
        cancelledCount: 3,
        missedCount: 8,
        avgWaitMinutes: 42,
        avgConsultMinutes: 14,
      }),
    });
    assert.equal(cardRes.status, 200);

    const pedRes = await fetch(`${baseUrl}/reports/daily-metrics`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'PED',
        metricDate: '2026-12-22',
        totalBooked: 20,
        completedCount: 18,
        cancelledCount: 1,
        missedCount: 1,
        avgWaitMinutes: 12,
        avgConsultMinutes: 10,
      }),
    });
    assert.equal(pedRes.status, 200);

    const upsertRes = await fetch(`${baseUrl}/reports/daily-metrics`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'CARD',
        metricDate: '2026-12-22',
        totalBooked: 35,
        completedCount: 25,
        cancelledCount: 2,
        missedCount: 8,
        avgWaitMinutes: 40,
        avgConsultMinutes: 14,
      }),
    });
    const upsertBody = await upsertRes.json();
    assert.equal(upsertRes.status, 200);
    assert.equal(upsertBody.data.completedCount, 25);
  });

  it('generates multi-table SQL JOIN performance report with SLA breach filtering', async () => {
    const allRes = await fetch(`${baseUrl}/reports/department-performance`, {
      headers: adminHeaders,
    });
    const allBody = await allRes.json();
    assert.equal(allRes.status, 200);
    assert.equal(allBody.meta.totalRows, 2);
    assert.equal(allBody.meta.breachedRows, 1);
    assert.equal(allBody.meta.compliantRows, 1);

    const breachRes = await fetch(`${baseUrl}/reports/department-performance?breachOnly=true`, {
      headers: adminHeaders,
    });
    const breachBody = await breachRes.json();
    assert.equal(breachRes.status, 200);
    assert.equal(breachBody.data.length, 1);
    assert.equal(breachBody.data[0].departmentCode, 'CARD');
    assert.equal(breachBody.data[0].sla.status, 'BREACH');
    assert.equal(breachBody.data[0].sla.waitBreached, true);
    assert.equal(breachBody.data[0].sla.loadBreached, true);
    assert.equal(breachBody.data[0].sla.noShowBreached, true);
  });

  it('blocks deleting SLA target referenced by metrics (FK RESTRICT -> 409) and allows deleting unreferenced one', async () => {
    const blockedRes = await fetch(`${baseUrl}/reports/sla-targets/${cardiologyId}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(blockedRes.status, 409);

    const tempRes = await fetch(`${baseUrl}/reports/sla-targets`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        departmentCode: 'TEMP',
        departmentName: 'Temporary',
        maxWaitMinutes: 20,
        maxDailyLoad: 15,
      }),
    });
    const tempBody = await tempRes.json();
    const delRes = await fetch(`${baseUrl}/reports/sla-targets/${tempBody.data.id}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    assert.equal(delRes.status, 204);

    const missingRes = await fetch(`${baseUrl}/reports/sla-targets/${tempBody.data.id}`, {
      headers: adminHeaders,
    });
    assert.equal(missingRes.status, 404);
  });

  it('rolls back failed SQLite transactions atomically', async () => {
    await assert.rejects(
      () =>
        withTransaction(async () => {
          await dbRun(
            `INSERT INTO department_sla_targets
               (department_code, department_name, max_wait_minutes, max_daily_load, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            ['ROLL', 'Rollback Dept', 20, 20, new Date().toISOString(), new Date().toISOString()]
          );
          throw new Error('Simulated failure');
        }),
      /Simulated failure/
    );

    const row = await dbGet('SELECT * FROM department_sla_targets WHERE department_code = ?', ['ROLL']);
    assert.equal(row, undefined);
    assert.ok(pediatricsId > 0);
  });
});
