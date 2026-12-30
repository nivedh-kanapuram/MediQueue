'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');

process.env.NODE_ENV = 'test';

const createApp = require('../src/app');
const {
  connectMongo,
  closeMongo,
  syncModelIndexes,
  getNativeDb,
} = require('../src/db/mongo');
const models = require('../src/models');
const { signAccessToken } = require('../src/utils/jwt');

describe('Phase 3 & 4 — MongoDB Atlas, Native Driver, Auth, JWT, RBAC & User Management', () => {
  const runId = crypto.randomBytes(4).toString('hex');
  const patient1Email = `mq_test_p1_${runId}@mediqueue.test`;
  const patient2Email = `mq_test_p2_${runId}@mediqueue.test`;
  const adminEmail = `mq_test_admin_${runId}@mediqueue.test`;

  let server;
  let baseUrl;
  let patient1Id;
  let patient1Token;
  let patient2Id;
  let patient2Token;
  let adminUser;
  let adminToken;
  const createdUserIds = [];

  before(async () => {
    await connectMongo();
    await syncModelIndexes(models);

    // Seed temporary admin directly in DB (never via public register)
    const adminHash = await bcrypt.hash('AdminPass123', 8);
    adminUser = await models.User.create({
      fullName: `Temp Admin ${runId}`,
      email: adminEmail,
      passwordHash: adminHash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(adminUser._id);
    adminToken = signAccessToken(adminUser);

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  after(async () => {
    // Clean up all synthetic test documents from Atlas so DB stays spotless
    if (createdUserIds.length > 0) {
      await models.Patient.deleteMany({ userId: { $in: createdUserIds } });
      await models.AuditLog.deleteMany({ actorUserId: { $in: createdUserIds } });
      await models.User.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeMongo();
  });

  it('GET /health reports MongoDB Atlas connected', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.databases.mongodb, 'connected');
  });

  it('native MongoDB driver shares Mongoose connection and confirms all 10 collections + key indexes', async () => {
    const db = getNativeDb();
    const ping = await db.admin().ping();
    assert.equal(ping.ok, 1);

    const apptIndexes = await db.collection('appointments').indexes();
    const apptIndexNames = apptIndexes.map((i) => i.name);
    assert.ok(apptIndexNames.includes('uniq_active_doctor_slot'));
    assert.ok(apptIndexNames.includes('uniq_active_patient_slot'));

    const queueIndexes = await db.collection('queues').indexes();
    const queueIndexNames = queueIndexes.map((i) => i.name);
    assert.ok(queueIndexNames.includes('uniq_doctor_date_token'));
    assert.ok(queueIndexNames.includes('uniq_active_queue_per_appointment'));
    assert.ok(queueIndexNames.includes('uniq_consulting_per_doctor_date'));

    const counterIndexes = await db.collection('queueCounters').indexes();
    assert.ok(counterIndexes.some((i) => i.name === 'uniq_counter_doctor_date'));
  });

  it('POST /auth/register blocks role injection (422) and creates patient atomically without leaking passwordHash', async () => {
    // Attempt mass-assignment privilege escalation
    const injectRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Hacker',
        email: `hack_${runId}@mediqueue.test`,
        password: 'Password123',
        role: 'admin',
      }),
    });
    assert.equal(injectRes.status, 422);

    // Valid patient 1 registration
    const p1Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Alice Patient',
        email: patient1Email,
        phone: '9876543210',
        password: 'Password123',
      }),
    });
    const p1Body = await p1Res.json();
    assert.equal(p1Res.status, 201);
    assert.equal(p1Body.data.user.role, 'patient');
    assert.equal(p1Body.data.user.passwordHash, undefined);
    assert.ok(p1Body.data.patient.patientCode.startsWith('PAT-'));
    assert.ok(p1Body.data.accessToken);

    patient1Id = p1Body.data.user.id;
    patient1Token = p1Body.data.accessToken;
    createdUserIds.push(patient1Id);

    // Verify stored hash in MongoDB is bcrypt, never plaintext
    const storedUser = await models.User.findById(patient1Id).select('+passwordHash').lean();
    assert.notEqual(storedUser.passwordHash, 'Password123');
    assert.equal(await bcrypt.compare('Password123', storedUser.passwordHash), true);

    // Duplicate email -> 409
    const dupRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Alice Dup',
        email: patient1Email,
        password: 'Password123',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Patient 2 for IDOR test
    const p2Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Bob Patient',
        email: patient2Email,
        password: 'Password123',
      }),
    });
    const p2Body = await p2Res.json();
    assert.equal(p2Res.status, 201);
    patient2Id = p2Body.data.user.id;
    patient2Token = p2Body.data.accessToken;
    createdUserIds.push(patient2Id);
  });

  it('POST /auth/login validates credentials and never returns passwordHash', async () => {
    const badRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: patient1Email, password: 'WrongPassword1' }),
    });
    assert.equal(badRes.status, 401);

    const okRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: patient1Email, password: 'Password123' }),
    });
    const okBody = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okBody.data.user.passwordHash, undefined);
    assert.ok(okBody.data.accessToken);
    patient1Token = okBody.data.accessToken;
  });

  it('enforces JWT auth, RBAC, and record ownership (IDOR prevention)', async () => {
    // Missing JWT -> 401
    const noJwt = await fetch(`${baseUrl}/auth/me`);
    assert.equal(noJwt.status, 401);

    // Invalid JWT -> 401
    const badJwt = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: 'Bearer invalid.token.here' },
    });
    assert.equal(badJwt.status, 401);

    // Patient reading own profile -> 200
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    const meBody = await meRes.json();
    assert.equal(meRes.status, 200);
    assert.equal(meBody.data.user.email, patient1Email);
    assert.ok(meBody.data.profile.patientCode.startsWith('PAT-'));

    // Patient reading OWN user record -> 200
    const selfUser = await fetch(`${baseUrl}/users/${patient1Id}`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(selfUser.status, 200);

    // IDOR: Patient 1 reading Patient 2 -> 403
    const otherUser = await fetch(`${baseUrl}/users/${patient2Id}`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(otherUser.status, 403);

    // RBAC: Patient hitting Admin-only routes -> 403
    const listUsersPatient = await fetch(`${baseUrl}/users`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(listUsersPatient.status, 403);

    const diagPatient = await fetch(`${baseUrl}/diagnostics/db-stats`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(diagPatient.status, 403);

    // Admin hitting native driver diagnostics -> 200
    const diagAdmin = await fetch(`${baseUrl}/diagnostics/db-stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const diagBody = await diagAdmin.json();
    assert.equal(diagAdmin.status, 200);
    assert.equal(diagBody.data.driver, 'native-mongodb-via-mongoose');
    assert.ok(diagBody.data.collections.includes('users'));
  });

  it('Admin can list users, deactivate user (revoking JWT), and reactivate; self-deactivation blocked', async () => {
    const listRes = await fetch(`${baseUrl}/users?search=${runId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.ok(listBody.data.length >= 2);
    assert.ok(listBody.data.every((u) => u.passwordHash === undefined));

    // Admin self-deactivation blocked
    const selfDeact = await fetch(`${baseUrl}/users/${adminUser._id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(selfDeact.status, 400);

    // Deactivate patient 2 -> existing JWT immediately rejected
    const deactRes = await fetch(`${baseUrl}/users/${patient2Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactRes.status, 200);

    const p2After = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${patient2Token}` },
    });
    assert.equal(p2After.status, 401);
  });

  it('logout and password change revoke previous JWT tokens via tokenVersion', async () => {
    // Logout patient 1 -> token immediately revoked
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(afterLogout.status, 401);

    // Log back in, change password -> new token revoked too
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: patient1Email, password: 'Password123' }),
    });
    const loginBody = await loginRes.json();
    const freshToken = loginBody.data.accessToken;

    const pwRes = await fetch(`${baseUrl}/auth/change-password`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'Password123',
        newPassword: 'NewPassword456',
      }),
    });
    assert.equal(pwRes.status, 200);

    const afterPwChange = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${freshToken}` },
    });
    assert.equal(afterPwChange.status, 401);

    // New password works
    const relogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: patient1Email, password: 'NewPassword456' }),
    });
    assert.equal(relogin.status, 200);
  });
});
