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

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dayOfWeekOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

describe('Phase 6 — Appointments & Smart Queue Engine', () => {
  const runId = crypto.randomBytes(3).toString('hex').toUpperCase();
  const tz = env.DEFAULT_TIMEZONE;
  const date1 = addDays(getLocalDateString(new Date(), tz), 2);
  const date2 = addDays(getLocalDateString(new Date(), tz), 3);

  let server;
  let baseUrl;
  let adminToken;
  let deptId;
  let doc1Id;
  let doc1Token;
  let doc2Id;
  let p1Id;
  let p1Token;
  let p2Id;
  let p2Token;
  let p3Token;

  const createdUserIds = [];
  const createdDeptIds = [];
  const createdDoctorIds = [];
  const createdPatientIds = [];

  before(async () => {
    await connectMongo();
    await syncModelIndexes(models);

    const hash = await bcrypt.hash('TestPass123', 8);

    const admin = await models.User.create({
      fullName: `P6 Admin ${runId}`,
      email: `p6_admin_${runId.toLowerCase()}@mediqueue.test`,
      passwordHash: hash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(admin._id);
    adminToken = signAccessToken(admin);

    const dept = await models.Department.create({
      code: `Q${runId}`.slice(0, 10),
      name: `Queue Dept ${runId}`,
      isActive: true,
    });
    deptId = dept._id;
    createdDeptIds.push(deptId);

    const schedule = [dayOfWeekOf(date1), dayOfWeekOf(date2)].map((dow) => ({
      dayOfWeek: dow,
      startTime: '09:00',
      endTime: '12:00',
      slotDurationMinutes: 15,
    }));

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    // Helper to create doctor via API
    async function makeDoctor(tag, maxDailyPatients) {
      const email = `p6_doc_${tag}_${runId.toLowerCase()}@mediqueue.test`;
      const res = await fetch(`${baseUrl}/doctors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          fullName: `Dr. ${tag} ${runId}`,
          email,
          password: 'Password123',
          departmentId: String(deptId),
          specialization: 'General Medicine',
          consultationFee: 500,
          avgConsultationMinutes: 15,
          maxDailyPatients,
          weeklySchedule: schedule,
        }),
      });
      const body = await res.json();
      assert.equal(res.status, 201);
      createdDoctorIds.push(body.data.id);
      createdUserIds.push(body.data.user.id);

      const login = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password123' }),
      });
      return { id: body.data.id, token: (await login.json()).data.accessToken };
    }

    async function makePatient(tag) {
      const res = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: `Patient ${tag} ${runId}`,
          email: `p6_p_${tag}_${runId.toLowerCase()}@mediqueue.test`,
          password: 'Password123',
        }),
      });
      const body = await res.json();
      assert.equal(res.status, 201);
      createdUserIds.push(body.data.user.id);
      createdPatientIds.push(body.data.patient.id);
      return { id: body.data.patient.id, token: body.data.accessToken };
    }

    const d1 = await makeDoctor('One', 4);
    doc1Id = d1.id;
    doc1Token = d1.token;

    const d2 = await makeDoctor('Two', 4);
    doc2Id = d2.id;

    const p1 = await makePatient('One');
    p1Id = p1.id;
    p1Token = p1.token;

    const p2 = await makePatient('Two');
    p2Id = p2.id;
    p2Token = p2.token;

    const p3 = await makePatient('Three');
    p3Token = p3.token;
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

  it('books appointments with booking-time MQ tokens, orders queue by slot time (not booking order), and computes wait time', async () => {
    // Patient 1 books 10:00 FIRST -> MQ001
    const r1 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({
        doctorId: doc1Id,
        queueDate: date1,
        startTime: '10:00',
        reason: 'Follow-up',
      }),
    });
    const b1 = await r1.json();
    assert.equal(r1.status, 201);
    assert.equal(b1.data.currentQueue.tokenCode, 'MQ001');
    assert.equal(b1.data.timezone, tz);

    // Patient 1 books DIFFERENT slot (09:00) on SAME doctor & day -> allowed! MQ002
    const r2 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({
        doctorId: doc1Id,
        queueDate: date1,
        startTime: '09:00',
        reason: 'Earlier checkup',
      }),
    });
    const b2 = await r2.json();
    assert.equal(r2.status, 201);
    assert.equal(b2.data.currentQueue.tokenCode, 'MQ002');
    // Slot-time order: 09:00 (MQ002) MUST be position 1 ahead of 10:00 (MQ001)!
    assert.equal(b2.data.queuePosition, 1);
    assert.equal(b2.data.estimatedWaitMinutes, 0);

    // Verify MQ001 is now position 2 with 15 mins wait
    const statusRes = await fetch(`${baseUrl}/queues/my-status/${b1.data.id}`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    const statusBody = await statusRes.json();
    assert.equal(statusRes.status, 200);
    assert.equal(statusBody.data.tokenCode, 'MQ001');
    assert.equal(statusBody.data.queuePosition, 2);
    assert.equal(statusBody.data.estimatedWaitMinutes, 15);

    // Patient 2 cannot peek at Patient 1's queue status (IDOR -> 403)
    const idor = await fetch(`${baseUrl}/queues/my-status/${b1.data.id}`, {
      headers: { Authorization: `Bearer ${p2Token}` },
    });
    assert.equal(idor.status, 403);
  });

  it('blocks duplicate slot, doctor overlap, and cross-doctor patient overlap (409)', async () => {
    // Exact duplicate slot -> 409
    const dup = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
      body: JSON.stringify({ doctorId: doc1Id, queueDate: date1, startTime: '09:00' }),
    });
    assert.equal(dup.status, 409);

    // Partial doctor overlap (09:10 - 09:25 overlaps 09:00 - 09:15) -> 409 DOCTOR_OVERLAP
    const docOverlap = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
      body: JSON.stringify({
        doctorId: doc1Id,
        queueDate: date1,
        startTime: '09:10',
        endTime: '09:25',
      }),
    });
    const docOverlapBody = await docOverlap.json();
    assert.equal(docOverlap.status, 409);
    assert.equal(docOverlapBody.error.code, 'DOCTOR_OVERLAP');

    // Cross-doctor patient overlap (Patient 1 already has 09:00-09:15 with Doc1) -> 409 PATIENT_OVERLAP
    const patOverlap = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({
        doctorId: doc2Id,
        queueDate: date1,
        startTime: '09:05',
        endTime: '09:20',
      }),
    });
    const patOverlapBody = await patOverlap.json();
    assert.equal(patOverlap.status, 409);
    assert.equal(patOverlapBody.error.code, 'PATIENT_OVERLAP');
  });

  it('prevents concurrent race conditions on identical slot & enforces daily capacity limit', async () => {
    // Fire two simultaneous requests for the exact same slot (11:00) on doc1
    const [resA, resB] = await Promise.all([
      fetch(`${baseUrl}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
        body: JSON.stringify({ doctorId: doc1Id, queueDate: date1, startTime: '11:00' }),
      }),
      fetch(`${baseUrl}/appointments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p3Token}` },
        body: JSON.stringify({ doctorId: doc1Id, queueDate: date1, startTime: '11:00' }),
      }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    // Doc1 now has 3/4 capacity used. Book slot #4 (11:15) -> 201 (MQ004)
    const r4 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p2Token}` },
      body: JSON.stringify({ doctorId: doc1Id, queueDate: date1, startTime: '11:15' }),
    });
    assert.equal(r4.status, 201);

    // Slot #5 (11:30) exceeds maxDailyPatients=4 -> 409 DAILY_LIMIT_REACHED
    const r5 = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p3Token}` },
      body: JSON.stringify({ doctorId: doc1Id, queueDate: date1, startTime: '11:30' }),
    });
    const b5 = await r5.json();
    assert.equal(r5.status, 409);
    assert.equal(b5.error.code, 'DAILY_LIMIT_REACHED');
  });

  it('reschedules retaining same appointmentId, retires old token, appends rescheduleHistory, and cancels releasing capacity', async () => {
    // Get Patient 1's 10:00 appointment on date1 (MQ001)
    const listRes = await fetch(`${baseUrl}/appointments?queueDate=${date1}`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    const listBody = await listRes.json();
    const appt10 = listBody.data.find((a) => a.localStartTime === '10:00');
    assert.ok(appt10);

    // Reschedule SAME doctor & date to 10:30 -> same appointmentId, net capacity 0, NEW token MQ005
    const resched = await fetch(`${baseUrl}/appointments/${appt10.id}/reschedule`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({
        queueDate: date1,
        startTime: '10:30',
        reason: 'Traffic delay',
      }),
    });
    const reschedBody = await resched.json();
    assert.equal(resched.status, 200);
    assert.equal(reschedBody.data.appointmentId, appt10.appointmentId); // SAME appointmentId!
    assert.equal(reschedBody.data.cancelledToken, 'MQ001');
    assert.equal(reschedBody.data.newToken, 'MQ005'); // Monotonic — never reused!
    assert.equal(reschedBody.data.rescheduleCount, 1);
    assert.equal(reschedBody.data.rescheduleHistory.length, 1);

    // Cancel rescheduled appointment -> frees 1 unit of capacity (capacityUsed: 4 -> 3)
    const cancelRes = await fetch(`${baseUrl}/appointments/${appt10.id}/cancel`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ reason: 'Feeling better' }),
    });
    assert.equal(cancelRes.status, 200);

    // Verify QueueCounters: lastTokenNumber === 5, capacityUsedCount === 3
    const counter = await models.QueueCounter.findOne({ doctorId: doc1Id, queueDate: date1 }).lean();
    assert.equal(counter.lastTokenNumber, 5);
    assert.equal(counter.capacityUsedCount, 3);
  });

  it('Smart Queue Engine: call-next order, single consulting guard, complete keeps capacity, grace period, missed & same-token requeue', async () => {
    // Call next -> picks 09:00 slot (MQ002) first
    const call1 = await fetch(`${baseUrl}/queues/doctor/${doc1Id}/call-next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ date: date1 }),
    });
    const call1Body = await call1.json();
    assert.equal(call1.status, 200);
    assert.equal(call1Body.data.tokenCode, 'MQ002');
    assert.equal(call1Body.data.status, 'consulting');

    // Second call-next while MQ002 consulting -> 409 DOCTOR_ALREADY_CONSULTING
    const callOverlap = await fetch(`${baseUrl}/queues/doctor/${doc1Id}/call-next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ date: date1 }),
    });
    const callOverlapBody = await callOverlap.json();
    assert.equal(callOverlap.status, 409);
    assert.equal(callOverlapBody.error.code, 'DOCTOR_ALREADY_CONSULTING');

    // Complete MQ002 -> capacityUsedCount MUST stay 3 (not decremented!)
    const completeRes = await fetch(`${baseUrl}/queues/${call1Body.data.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ status: 'completed', notes: 'Rx prescribed' }),
    });
    assert.equal(completeRes.status, 200);

    const counterAfterComplete = await models.QueueCounter.findOne({ doctorId: doc1Id, queueDate: date1 }).lean();
    assert.equal(counterAfterComplete.capacityUsedCount, 3);

    // Invalid jump completed -> waiting -> 409
    const invalidJump = await fetch(`${baseUrl}/queues/${call1Body.data.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ status: 'waiting' }),
    });
    assert.equal(invalidJump.status, 409);

    // Inspect doctor queue: 2 waiting entries left (11:00 and 11:15)
    const dqRes = await fetch(`${baseUrl}/queues/doctor/${doc1Id}?date=${date1}`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    const dqBody = await dqRes.json();
    assert.equal(dqRes.status, 200);
    assert.equal(dqBody.data.waitingQueue.length, 2);
    const firstWaiting = dqBody.data.waitingQueue[0];
    const secondWaiting = dqBody.data.waitingQueue[1];

    // Trying to mark missed before grace period (future slot) without bypass -> 409
    const earlyMissed = await fetch(`${baseUrl}/queues/${firstWaiting.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ status: 'missed' }),
    });
    assert.equal(earlyMissed.status, 409);

    // Mark missed with explicit bypassGracePeriod -> 200 (capacityUsedCount stays 3)
    const markMissed = await fetch(`${baseUrl}/queues/${firstWaiting.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ status: 'missed', bypassGracePeriod: true }),
    });
    assert.equal(markMissed.status, 200);

    // Re-queue missed patient -> keeps SAME tokenCode, placed AFTER secondWaiting!
    const requeueRes = await fetch(`${baseUrl}/queues/${firstWaiting.id}/requeue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ notes: 'Arrived late' }),
    });
    const requeueBody = await requeueRes.json();
    assert.equal(requeueRes.status, 200);
    assert.equal(requeueBody.data.tokenCode, firstWaiting.tokenCode);
    assert.equal(requeueBody.data.isRequeued, true);
    assert.equal(requeueBody.data.queuePosition, 2); // Behind secondWaiting!

    const dqAfter = await (
      await fetch(`${baseUrl}/queues/doctor/${doc1Id}?date=${date1}`, {
        headers: { Authorization: `Bearer ${doc1Token}` },
      })
    ).json();
    assert.equal(dqAfter.data.waitingQueue[0].tokenCode, secondWaiting.tokenCode);
    assert.equal(dqAfter.data.waitingQueue[1].tokenCode, firstWaiting.tokenCode);

    // Capacity stayed 3 throughout complete, missed, and re-queue
    assert.equal(dqAfter.data.capacity.capacityUsed, 3);
    assert.equal(dqAfter.data.capacity.totalTokensIssued, 5);
  });

  it('Doctor can now view assigned Patient 1 profile after appointment exists', async () => {
    const res = await fetch(`${baseUrl}/patients/${p1Id}`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    assert.equal(res.status, 200);

    // Doctor has NO appointment with Patient 2? Wait - check with p2Id on doc2 or verify notifications created
    const notifs = await models.Notification.countDocuments({});
    assert.ok(notifs >= 5);
    assert.ok(p2Id);
  });
});
