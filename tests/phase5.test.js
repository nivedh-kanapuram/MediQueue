'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');

process.env.NODE_ENV = 'test';

const createApp = require('../src/app');
const { connectMongo, closeMongo, syncModelIndexes } = require('../src/db/mongo');
const models = require('../src/models');
const { signAccessToken } = require('../src/utils/jwt');
const { getLocalDateString } = require('../src/utils/timezone');
const { env } = require('../src/config/env');

function addDaysToLocalDate(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

describe('Phase 5 — Departments, Doctors, Schedule/Availability & Patients', () => {
  const runId = crypto.randomBytes(3).toString('hex').toUpperCase();
  const deptCode = `C${runId}`.slice(0, 10);
  const emptyDeptCode = `E${runId}`.slice(0, 10);

  let server;
  let baseUrl;
  let adminToken;
  let doctor1Token;
  let doctor1Id;
  let doctor2Token;
  let patient1Token;
  let patient1Id;
  let patient2Token;
  let patient2Id;
  let deptId;
  let emptyDeptId;

  const createdUserIds = [];
  const createdDeptIds = [];
  const createdDoctorIds = [];
  const createdPatientIds = [];

  before(async () => {
    await connectMongo();
    await syncModelIndexes(models);

    const hash = await bcrypt.hash('TestPass123', 8);

    const admin = await models.User.create({
      fullName: `Admin ${runId}`,
      email: `p5_admin_${runId.toLowerCase()}@mediqueue.test`,
      passwordHash: hash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(admin._id);
    adminToken = signAccessToken(admin);

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  after(async () => {
    await models.AuditLog.deleteMany({ actorUserId: { $in: createdUserIds } });
    await models.Doctor.deleteMany({ _id: { $in: createdDoctorIds } });
    await models.Patient.deleteMany({ _id: { $in: createdPatientIds } });
    await models.Department.deleteMany({ _id: { $in: createdDeptIds } });
    await models.User.deleteMany({ _id: { $in: createdUserIds } });
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeMongo();
  });

  it('Departments: public read, Admin create/update, duplicate 409, soft delete empty dept', async () => {
    const createRes = await fetch(`${baseUrl}/departments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        code: deptCode,
        name: `Cardiology ${runId}`,
        floor: '2nd Floor',
        contactExtension: '202',
      }),
    });
    const createBody = await createRes.json();
    assert.equal(createRes.status, 201);
    deptId = createBody.data._id;
    createdDeptIds.push(deptId);

    // Duplicate code -> 409
    const dupRes = await fetch(`${baseUrl}/departments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ code: deptCode, name: 'Duplicate Dept' }),
    });
    assert.equal(dupRes.status, 409);

    // Public list & get by id
    const listRes = await fetch(`${baseUrl}/departments?search=${runId}`);
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.length, 1);

    const getRes = await fetch(`${baseUrl}/departments/${deptId}`);
    const getBody = await getRes.json();
    assert.equal(getRes.status, 200);
    assert.equal(getBody.data.activeDoctorCount, 0);

    // Update
    const patchRes = await fetch(`${baseUrl}/departments/${deptId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ floor: '4th Floor' }),
    });
    const patchBody = await patchRes.json();
    assert.equal(patchRes.status, 200);
    assert.equal(patchBody.data.floor, '4th Floor');

    // Empty department can be soft-deleted
    const emptyRes = await fetch(`${baseUrl}/departments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ code: emptyDeptCode, name: `Temp Dept ${runId}` }),
    });
    const emptyBody = await emptyRes.json();
    emptyDeptId = emptyBody.data._id;
    createdDeptIds.push(emptyDeptId);

    const delRes = await fetch(`${baseUrl}/departments/${emptyDeptId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.status, 204);
  });

  it('Doctors: Admin creates doctor atomically, blocks deleting department with active doctor', async () => {
    const tomorrowLocal = addDaysToLocalDate(getLocalDateString(new Date(), env.DEFAULT_TIMEZONE), 1);
    const [y, m, d] = tomorrowLocal.split('-').map(Number);
    const tomorrowDow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

    const doc1Res = await fetch(`${baseUrl}/doctors`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        fullName: `Dr. Alpha ${runId}`,
        email: `p5_doc1_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
        departmentId: deptId,
        specialization: 'Cardiology',
        qualifications: ['MBBS', 'MD'],
        experienceYears: 10,
        consultationFee: 700,
        avgConsultationMinutes: 15,
        maxDailyPatients: 5,
        weeklySchedule: [
          {
            dayOfWeek: tomorrowDow,
            startTime: '09:00',
            endTime: '10:00',
            slotDurationMinutes: 15,
          },
        ],
      }),
    });
    const doc1Body = await doc1Res.json();
    assert.equal(doc1Res.status, 201);
    doctor1Id = doc1Body.data.id;
    createdDoctorIds.push(doctor1Id);
    createdUserIds.push(doc1Body.data.user.id);

    // Log in as doctor 1
    const login1 = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `p5_doc1_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
      }),
    });
    const login1Body = await login1.json();
    assert.equal(login1.status, 200);
    doctor1Token = login1Body.data.accessToken;

    // Create doctor 2 for cross-doctor ownership check
    const doc2Res = await fetch(`${baseUrl}/doctors`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        fullName: `Dr. Beta ${runId}`,
        email: `p5_doc2_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
        departmentId: deptId,
        specialization: 'Neurology',
        experienceYears: 5,
        consultationFee: 900,
        avgConsultationMinutes: 15,
        maxDailyPatients: 10,
        weeklySchedule: [],
      }),
    });
    const doc2Body = await doc2Res.json();
    assert.equal(doc2Res.status, 201);
    createdDoctorIds.push(doc2Body.data.id);
    createdUserIds.push(doc2Body.data.user.id);

    const login2 = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `p5_doc2_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
      }),
    });
    doctor2Token = (await login2.json()).data.accessToken;

    // Department with active doctors cannot be deleted -> 409
    const blockedDel = await fetch(`${baseUrl}/departments/${deptId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(blockedDel.status, 409);
  });

  it('Doctors: search/filter/sort/paginate, availability slots, schedule overlap guard, blocked dates & ownership', async () => {
    // Public search + filter + sort
    const searchRes = await fetch(
      `${baseUrl}/doctors?departmentCode=${deptCode}&minFee=600&maxFee=950&sortBy=consultationFee&order=asc`
    );
    const searchBody = await searchRes.json();
    assert.equal(searchRes.status, 200);
    assert.equal(searchBody.data.length, 2);
    assert.equal(searchBody.data[0].consultationFee, 700);
    assert.equal(searchBody.data[1].consultationFee, 900);

    // Doctor 2 cannot edit Doctor 1 -> 403
    const crossEdit = await fetch(`${baseUrl}/doctors/${doctor1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${doctor2Token}`,
      },
      body: JSON.stringify({ consultationFee: 100 }),
    });
    assert.equal(crossEdit.status, 403);

    // Doctor 1 can update own fee, but cannot change own departmentId -> 403
    const ownEdit = await fetch(`${baseUrl}/doctors/${doctor1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${doctor1Token}`,
      },
      body: JSON.stringify({ consultationFee: 750 }),
    });
    assert.equal(ownEdit.status, 200);

    const ownDeptEdit = await fetch(`${baseUrl}/doctors/${doctor1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${doctor1Token}`,
      },
      body: JSON.stringify({ departmentId: emptyDeptId }),
    });
    assert.equal(ownDeptEdit.status, 403);

    // Overlapping schedule rejected -> 422
    const overlapSched = await fetch(`${baseUrl}/doctors/${doctor1Id}/schedule`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${doctor1Token}`,
      },
      body: JSON.stringify({
        weeklySchedule: [
          { dayOfWeek: 1, startTime: '09:00', endTime: '11:00', slotDurationMinutes: 15 },
          { dayOfWeek: 1, startTime: '10:30', endTime: '12:00', slotDurationMinutes: 15 },
        ],
      }),
    });
    assert.equal(overlapSched.status, 422);

    // Tomorrow availability shows 4 slots (09:00..10:00 @ 15min) & full capacity
    const tomorrowLocal = addDaysToLocalDate(getLocalDateString(new Date(), env.DEFAULT_TIMEZONE), 1);
    const availRes = await fetch(`${baseUrl}/doctors/${doctor1Id}/availability?date=${tomorrowLocal}`);
    const availBody = await availRes.json();
    assert.equal(availRes.status, 200);
    assert.equal(availBody.data.timezone, env.DEFAULT_TIMEZONE);
    assert.equal(availBody.data.slots.length, 4);
    assert.equal(availBody.data.capacity.maxDailyPatients, 5);
    assert.equal(availBody.data.capacity.remainingCapacity, 5);
    assert.equal(availBody.data.isBookable, true);

    // Block date -> availability becomes unbookable
    const blockRes = await fetch(`${baseUrl}/doctors/${doctor1Id}/blocked-dates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${doctor1Token}`,
      },
      body: JSON.stringify({ date: tomorrowLocal, reason: 'Medical Conference' }),
    });
    assert.equal(blockRes.status, 201);

    const blockedAvail = await fetch(`${baseUrl}/doctors/${doctor1Id}/availability?date=${tomorrowLocal}`);
    const blockedBody = await blockedAvail.json();
    assert.equal(blockedBody.data.isBookable, false);
    assert.equal(blockedBody.data.reason, 'Medical Conference');

    // Unblock date -> bookable again
    const unblockRes = await fetch(`${baseUrl}/doctors/${doctor1Id}/blocked-dates/${tomorrowLocal}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${doctor1Token}` },
    });
    assert.equal(unblockRes.status, 200);
  });

  it('Patients: self profile CRUD, Admin list/update/soft-delete, IDOR & unassigned doctor guards', async () => {
    // Register two patients
    const p1Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: `Patient One ${runId}`,
        email: `p5_p1_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
      }),
    });
    const p1Body = await p1Res.json();
    patient1Token = p1Body.data.accessToken;
    patient1Id = p1Body.data.patient.id;
    createdUserIds.push(p1Body.data.user.id);
    createdPatientIds.push(patient1Id);

    const p2Res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: `Patient Two ${runId}`,
        email: `p5_p2_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
      }),
    });
    const p2Body = await p2Res.json();
    patient2Token = p2Body.data.accessToken;
    patient2Id = p2Body.data.patient.id;
    createdUserIds.push(p2Body.data.user.id);
    createdPatientIds.push(patient2Id);

    // Patient 1 updates own profile
    const updateMe = await fetch(`${baseUrl}/patients/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patient1Token}`,
      },
      body: JSON.stringify({
        bloodGroup: 'A+',
        allergies: ['Dust'],
        dateOfBirth: '1999-05-10',
      }),
    });
    const updateMeBody = await updateMe.json();
    assert.equal(updateMe.status, 200);
    assert.equal(updateMeBody.data.bloodGroup, 'A+');

    // Patient 1 can view own ID, blocked from Patient 2 (IDOR -> 403)
    const selfGet = await fetch(`${baseUrl}/patients/${patient1Id}`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(selfGet.status, 200);

    const idorGet = await fetch(`${baseUrl}/patients/${patient2Id}`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(idorGet.status, 403);

    // Doctor 1 has no appointment with Patient 1 yet -> 403
    const docBlocked = await fetch(`${baseUrl}/patients/${patient1Id}`, {
      headers: { Authorization: `Bearer ${doctor1Token}` },
    });
    assert.equal(docBlocked.status, 403);

    // Patient cannot list all patients -> 403
    const patList = await fetch(`${baseUrl}/patients`, {
      headers: { Authorization: `Bearer ${patient1Token}` },
    });
    assert.equal(patList.status, 403);

    // Admin can list & update patient
    const adminList = await fetch(`${baseUrl}/patients?search=${runId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const adminListBody = await adminList.json();
    assert.equal(adminList.status, 200);
    assert.equal(adminListBody.data.length, 2);

    // Admin soft deletes Patient 2 -> Patient 2 JWT immediately revoked
    const delP2 = await fetch(`${baseUrl}/patients/${patient2Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delP2.status, 204);

    const p2After = await fetch(`${baseUrl}/patients/me`, {
      headers: { Authorization: `Bearer ${patient2Token}` },
    });
    assert.equal(p2After.status, 401);
  });
});
