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
const { getLocalDateString, formatTime12Hour } = require('../src/utils/timezone');
const { env } = require('../src/config/env');
const { DEFAULT_CONSULTATION_SESSIONS } = require('../src/config/constants');

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dayOfWeekOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

describe('Two-Session Consultation Hours (Morning 9AM–1PM & Evening 4PM–10:30PM)', () => {
  const runId = crypto.randomBytes(3).toString('hex').toUpperCase();
  const queueDate = addDays(getLocalDateString(new Date(), env.DEFAULT_TIMEZONE), 3);
  const dow = dayOfWeekOf(queueDate);

  let server;
  let baseUrl;
  let adminToken;
  let deptId;
  let docId;
  let p1Token;
  let p2Token;
  let morningApptId;
  let morningApptCode;

  const createdUserIds = [];
  const createdDeptIds = [];
  const createdDoctorIds = [];
  const createdPatientIds = [];

  before(async () => {
    await connectMongo();
    await syncModelIndexes(models);

    const hash = await bcrypt.hash('TestPass123', 8);
    const admin = await models.User.create({
      fullName: `SESS Admin ${runId}`,
      email: `sess_admin_${runId.toLowerCase()}@mediqueue.test`,
      passwordHash: hash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(admin._id);
    adminToken = signAccessToken(admin);

    const dept = await models.Department.create({
      code: `X${runId}`.slice(0, 10),
      name: `Sessions Dept ${runId}`,
      isActive: true,
    });
    deptId = dept._id;
    createdDeptIds.push(deptId);

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    // Create doctor with exact standard two-session schedule
    const docRes = await fetch(`${baseUrl}/doctors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        fullName: `Dr. TwoSession ${runId}`,
        email: `sess_doc_${runId.toLowerCase()}@mediqueue.test`,
        password: 'Password123',
        departmentId: String(deptId),
        specialization: 'General Medicine',
        consultationFee: 600,
        avgConsultationMinutes: 15,
        maxDailyPatients: 20,
        weeklySchedule: DEFAULT_CONSULTATION_SESSIONS.map((s) => ({
          dayOfWeek: dow,
          startTime: s.startTime,
          endTime: s.endTime,
          slotDurationMinutes: 15,
        })),
      }),
    });
    const docBody = await docRes.json();
    assert.equal(docRes.status, 201);
    docId = docBody.data.id;
    createdDoctorIds.push(docId);
    createdUserIds.push(docBody.data.user.id);

    for (const tag of ['p1', 'p2']) {
      const pRes = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: `Sess ${tag} ${runId}`,
          email: `sess_${tag}_${runId.toLowerCase()}@mediqueue.test`,
          password: 'Password123',
        }),
      });
      const pBody = await pRes.json();
      createdUserIds.push(pBody.data.user.id);
      createdPatientIds.push(pBody.data.patient.id);
      if (tag === 'p1') p1Token = pBody.data.accessToken;
      else p2Token = pBody.data.accessToken;
    }
  });

  after(async () => {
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
    await closeMongo();
  });

  it('formatTime12Hour handles midnight, noon, break, and evening edge cases accurately', () => {
    assert.equal(formatTime12Hour('00:00'), '12:00 AM');
    assert.equal(formatTime12Hour('09:00'), '09:00 AM');
    assert.equal(formatTime12Hour('12:00'), '12:00 PM');
    assert.equal(formatTime12Hour('12:45'), '12:45 PM');
    assert.equal(formatTime12Hour('13:00'), '01:00 PM');
    assert.equal(formatTime12Hour('16:00'), '04:00 PM');
    assert.equal(formatTime12Hour('22:15'), '10:15 PM');
    assert.equal(formatTime12Hour('22:30'), '10:30 PM');
  });

  it('generates Morning (16 slots) and Evening (26 slots) with zero break slots', async () => {
    const res = await fetch(`${baseUrl}/doctors/${docId}/availability?date=${queueDate}`);
    const body = await res.json();
    assert.equal(res.status, 200);

    const slots = body.data.slots;
    const morning = slots.filter((s) => s.session === 'morning');
    const evening = slots.filter((s) => s.session === 'evening');

    assert.equal(morning.length, 16); // 09:00..12:45
    assert.equal(morning[0].displayStartTime, '09:00 AM');
    assert.equal(morning[morning.length - 1].displayStartTime, '12:45 PM');
    assert.equal(morning[morning.length - 1].displayEndTime, '01:00 PM');

    assert.equal(evening.length, 26); // 16:00..22:15
    assert.equal(evening[0].displayStartTime, '04:00 PM');
    assert.equal(evening[evening.length - 1].displayStartTime, '10:15 PM');
    assert.equal(evening[evening.length - 1].displayEndTime, '10:30 PM');

    // No slot inside 01:00 PM – 04:00 PM break
    assert.equal(slots.some((s) => s.startTime >= '13:00' && s.startTime < '16:00'), false);
  });

  it('allows booking morning & evening boundaries and blocks break / after-hours / overlaps', async () => {
    // 09:00 AM morning start -> 201 MQ001
    const r1 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ doctorId: docId, queueDate, startTime: '09:00' }),
    });
    const b1 = await r1.json();
    assert.equal(r1.status, 201);
    assert.equal(b1.data.currentQueue.tokenCode, 'MQ001');
    morningApptId = b1.data.id;
    morningApptCode = b1.data.appointmentId;

    // 12:45 PM last morning slot -> 201 MQ002
    const r2 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ doctorId: docId, queueDate, startTime: '12:45' }),
    });
    assert.equal(r2.status, 201);

    // 04:00 PM evening start -> 201 MQ003
    const r3 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
      body: JSON.stringify({ doctorId: docId, queueDate, startTime: '16:00' }),
    });
    assert.equal(r3.status, 201);

    // 10:15 PM last evening slot (ends 10:30 PM) -> 201 MQ004
    const r4 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
      body: JSON.stringify({ doctorId: docId, queueDate, startTime: '22:15' }),
    });
    assert.equal(r4.status, 201);

    // Reject break slots & boundary overflows -> 422
    for (const bad of [
      { startTime: '13:00' },
      { startTime: '14:30' },
      { startTime: '15:45' },
      { startTime: '12:50', endTime: '13:05' },
      { startTime: '22:20', endTime: '22:35' },
    ]) {
      const badRes = await fetch(`${baseUrl}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
        body: JSON.stringify({ doctorId: docId, queueDate, ...bad }),
      });
      assert.equal(badRes.status, 422, `Expected 422 for ${JSON.stringify(bad)}`);
    }

    // Overlap inside evening session -> 409 DOCTOR_OVERLAP
    const ovRes = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ doctorId: docId, queueDate, startTime: '16:05', endTime: '16:20' }),
    });
    assert.equal(ovRes.status, 409);

    // Booked slot flagged in availability
    const availAfter = await (
      await fetch(`${baseUrl}/doctors/${docId}/availability?date=${queueDate}`)
    ).json();
    const slot4pm = availAfter.data.slots.find((s) => s.startTime === '16:00');
    assert.equal(slot4pm.isAvailable, false);
    assert.equal(slot4pm.reason, 'BOOKED');
  });

  it('reschedules from Morning session (09:00 AM) to Evening session (05:00 PM) keeping appointmentId', async () => {
    const res = await fetch(`${baseUrl}/appointments/${morningApptId}/reschedule`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ queueDate, startTime: '17:00', reason: 'Moved to evening' }),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.appointmentId, morningApptCode);
    assert.equal(body.data.cancelledToken, 'MQ001');
    assert.equal(body.data.newToken, 'MQ005');
    assert.equal(body.data.localStartTime, '17:00');
  });

  it('persists saving, editing, removing windows via PUT /doctors/:id/schedule and keeps disabled days off', async () => {
    // 1. Verify both windows persisted and returned by GET /doctors/:id
    const getRes1 = await fetch(`${baseUrl}/doctors/${docId}`);
    const getBody1 = await getRes1.json();
    assert.equal(getRes1.status, 200);
    const savedForDay = getBody1.data.weeklySchedule.filter((w) => w.dayOfWeek === dow);
    assert.equal(savedForDay.length, 2);

    // 2. Disabled weekday (next day != dow) remains unavailable
    const disabledDate = addDays(queueDate, 1);
    const disabledAvail = await (
      await fetch(`${baseUrl}/doctors/${docId}/availability?date=${disabledDate}`)
    ).json();
    assert.equal(disabledAvail.data.isBookable, false);
    assert.equal(disabledAvail.data.slots.length, 0);

    // 3. Edit evening window to 04:00 PM – 09:00 PM (20 evening slots)
    const editedSchedule = [
      { dayOfWeek: dow, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 15 },
      { dayOfWeek: dow, startTime: '16:00', endTime: '21:00', slotDurationMinutes: 15 },
    ];
    const editRes = await fetch(`${baseUrl}/doctors/${docId}/schedule`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ weeklySchedule: editedSchedule }),
    });
    assert.equal(editRes.status, 200);

    const availEdited = await (
      await fetch(`${baseUrl}/doctors/${docId}/availability?date=${queueDate}`)
    ).json();
    const eveningEdited = availEdited.data.slots.filter((s) => s.session === 'evening');
    assert.equal(eveningEdited.length, 20);
    assert.equal(eveningEdited[eveningEdited.length - 1].displayEndTime, '09:00 PM');

    // 4. Remove evening window -> only 16 morning slots remain
    const morningOnlyRes = await fetch(`${baseUrl}/doctors/${docId}/schedule`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        weeklySchedule: [
          { dayOfWeek: dow, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 15 },
        ],
      }),
    });
    assert.equal(morningOnlyRes.status, 200);

    const availMorningOnly = await (
      await fetch(`${baseUrl}/doctors/${docId}/availability?date=${queueDate}`)
    ).json();
    assert.equal(availMorningOnly.data.slots.length, 16);
    assert.equal(availMorningOnly.data.slots.some((s) => s.session === 'evening'), false);

    // 5. Restore both windows and verify GET returns both again
    const restoreRes = await fetch(`${baseUrl}/doctors/${docId}/schedule`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        weeklySchedule: DEFAULT_CONSULTATION_SESSIONS.map((s) => ({
          dayOfWeek: dow,
          startTime: s.startTime,
          endTime: s.endTime,
          slotDurationMinutes: 15,
        })),
      }),
    });
    assert.equal(restoreRes.status, 200);
    const getBody2 = await (await fetch(`${baseUrl}/doctors/${docId}`)).json();
    assert.equal(getBody2.data.weeklySchedule.filter((w) => w.dayOfWeek === dow).length, 2);
  });
});
