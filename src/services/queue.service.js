'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const {
  ROLES,
  ERROR_CODES,
  QUEUE_STATUS,
  APPOINTMENT_STATUS,
  ACTIVE_APPOINTMENT_STATUSES,
  ALLOWED_QUEUE_TRANSITIONS,
} = require('../config/constants');
const { env } = require('../config/env');
const { getLocalDateString } = require('../utils/timezone');
const { writeAuditLog } = require('../utils/audit');
const { createNotification } = require('../utils/notify');
const { Queue, Appointment, Doctor, Patient, QueueCounter } = require('../models');

/**
 * Sorts active waiting entries according to approved turn-order rules:
 *  1. On-time patients before re-queued late arrivals (isRequeued ASC)
 *  2. On-time patients by (startAt ASC, tokenNumber ASC)
 *  3. Re-queued late arrivals by (requeuedAt ASC, tokenNumber ASC)
 */
function sortWaitingEntries(entries) {
  return [...entries].sort((a, b) => {
    const reqA = a.isRequeued ? 1 : 0;
    const reqB = b.isRequeued ? 1 : 0;
    if (reqA !== reqB) return reqA - reqB;

    if (reqA === 0) {
      const startDiff = new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
      if (startDiff !== 0) return startDiff;
      return a.tokenNumber - b.tokenNumber;
    }

    const rTimeA = a.requeuedAt ? new Date(a.requeuedAt).getTime() : 0;
    const rTimeB = b.requeuedAt ? new Date(b.requeuedAt).getTime() : 0;
    if (rTimeA !== rTimeB) return rTimeA - rTimeB;
    return a.tokenNumber - b.tokenNumber;
  });
}

function getConsultingRemainingMinutes(consultingEntry, avgConsultationMinutes, now = new Date()) {
  if (!consultingEntry) return 0;
  const startedAt = consultingEntry.startedAt || consultingEntry.calledAt || now;
  const elapsedMinutes = Math.max(0, (now.getTime() - new Date(startedAt).getTime()) / 60000);
  return Math.max(0, Math.ceil(avgConsultationMinutes - elapsedMinutes));
}

function assertDoctorOrAdminAccess(actor, doctorId) {
  if (actor.role === ROLES.ADMIN) return;
  if (actor.role === ROLES.DOCTOR && String(actor.doctorId) === String(doctorId)) return;
  throw new AppError(
    'You do not have permission to manage this doctor queue',
    403,
    ERROR_CODES.FORBIDDEN
  );
}

function formatQueueEntry(q, extra = {}) {
  const obj = q.toObject ? q.toObject() : q;
  return {
    id: String(obj._id),
    appointmentId:
      obj.appointmentId && typeof obj.appointmentId === 'object'
        ? obj.appointmentId.appointmentId || String(obj.appointmentId._id)
        : String(obj.appointmentId),
    appointmentObjectId:
      obj.appointmentId && typeof obj.appointmentId === 'object'
        ? String(obj.appointmentId._id)
        : String(obj.appointmentId),
    doctorId: String(obj.doctorId),
    patient:
      obj.patientId && typeof obj.patientId === 'object'
        ? {
            id: String(obj.patientId._id),
            patientCode: obj.patientId.patientCode,
            fullName:
              obj.patientId.userId && typeof obj.patientId.userId === 'object'
                ? obj.patientId.userId.fullName
                : undefined,
          }
        : String(obj.patientId),
    queueDate: obj.queueDate,
    tokenNumber: obj.tokenNumber,
    tokenCode: obj.tokenCode,
    startAt: obj.startAt,
    status: obj.status,
    isRequeued: Boolean(obj.isRequeued),
    requeuedAt: obj.requeuedAt,
    calledAt: obj.calledAt,
    startedAt: obj.startedAt,
    completedAt: obj.completedAt,
    missedAt: obj.missedAt,
    cancelledAt: obj.cancelledAt,
    notes: obj.notes,
    ...extra,
  };
}

/**
 * Computes queuePosition & estimatedWaitMinutes for a specific queue entry.
 */
async function computeQueueMetricsForDoctorDate(doctorId, queueDate, targetQueueId = null) {
  const [doctor, counter, allEntries, activeApptCount] = await Promise.all([
    Doctor.findById(doctorId).select('avgConsultationMinutes maxDailyPatients').lean(),
    QueueCounter.findOne({ doctorId, queueDate }).lean(),
    Queue.find({ doctorId, queueDate })
      .populate({
        path: 'patientId',
        select: 'patientCode userId',
        populate: { path: 'userId', select: 'fullName' },
      })
      .populate('appointmentId', 'appointmentId startAt endAt status reason')
      .lean(),
    Appointment.countDocuments({
      doctorId,
      queueDate,
      status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    }),
  ]);

  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const avgMins = doctor.avgConsultationMinutes || 15;
  const now = new Date();
  const consulting = allEntries.find((e) => e.status === QUEUE_STATUS.CONSULTING) || null;
  const waitingSorted = sortWaitingEntries(allEntries.filter((e) => e.status === QUEUE_STATUS.WAITING));
  const completed = allEntries.filter((e) => e.status === QUEUE_STATUS.COMPLETED);
  const missed = allEntries.filter((e) => e.status === QUEUE_STATUS.MISSED);
  const cancelled = allEntries.filter((e) => e.status === QUEUE_STATUS.CANCELLED);

  const consultingRemaining = getConsultingRemainingMinutes(consulting, avgMins, now);

  const waitingWithEstimates = waitingSorted.map((entry, idx) => ({
    ...entry,
    queuePosition: idx + 1,
    estimatedWaitMinutes: consultingRemaining + idx * avgMins,
  }));

  let targetMetrics = null;
  if (targetQueueId) {
    const idStr = String(targetQueueId);
    const waitingMatch = waitingWithEstimates.find((e) => String(e._id) === idStr);
    if (waitingMatch) {
      targetMetrics = {
        queuePosition: waitingMatch.queuePosition,
        patientsAhead: waitingMatch.queuePosition - 1,
        estimatedWaitMinutes: waitingMatch.estimatedWaitMinutes,
      };
    } else if (consulting && String(consulting._id) === idStr) {
      targetMetrics = { queuePosition: 0, patientsAhead: 0, estimatedWaitMinutes: 0 };
    } else {
      targetMetrics = { queuePosition: null, patientsAhead: null, estimatedWaitMinutes: null };
    }
  }

  const totalTokensIssued = counter ? counter.lastTokenNumber : 0;
  const capacityUsed = counter ? counter.capacityUsedCount : 0;

  return {
    doctorId: String(doctorId),
    queueDate,
    avgConsultationMinutes: avgMins,
    gracePeriodMinutes: env.QUEUE_GRACE_PERIOD_MINUTES,
    capacity: {
      maxDailyPatients: doctor.maxDailyPatients,
      totalTokensIssued,
      capacityUsed,
      remainingCapacity: Math.max(0, doctor.maxDailyPatients - capacityUsed),
      currentlyActive: activeApptCount,
    },
    currentConsulting: consulting ? formatQueueEntry(consulting) : null,
    waitingQueue: waitingWithEstimates.map((e) =>
      formatQueueEntry(e, {
        queuePosition: e.queuePosition,
        estimatedWaitMinutes: e.estimatedWaitMinutes,
      })
    ),
    completedQueue: completed.map((e) => formatQueueEntry(e)),
    missedQueue: missed.map((e) => formatQueueEntry(e)),
    cancelledQueue: cancelled.map((e) => formatQueueEntry(e)),
    targetMetrics,
  };
}

async function getDoctorQueue(doctorId, dateQuery, actor) {
  assertDoctorOrAdminAccess(actor, doctorId);
  const queueDate = dateQuery || getLocalDateString(new Date(), env.DEFAULT_TIMEZONE);
  const result = await computeQueueMetricsForDoctorDate(doctorId, queueDate);
  delete result.targetMetrics;
  return result;
}

async function getMyQueueStatus(appointmentParamId, actor) {
  const appointment = await Appointment.findById(appointmentParamId)
    .populate('doctorId', 'doctorCode specialization avgConsultationMinutes userId')
    .lean();
  if (!appointment) {
    throw new AppError('Appointment not found', 404, ERROR_CODES.NOT_FOUND);
  }

  // Ownership / assignment check
  if (actor.role === ROLES.PATIENT && String(appointment.patientId) !== String(actor.patientId)) {
    throw new AppError('You can only track your own appointment queue status', 403, ERROR_CODES.FORBIDDEN);
  }
  if (actor.role === ROLES.DOCTOR && String(appointment.doctorId._id) !== String(actor.doctorId)) {
    throw new AppError('You can only view queues for your own appointments', 403, ERROR_CODES.FORBIDDEN);
  }

  const queueEntry = appointment.currentQueueId
    ? await Queue.findById(appointment.currentQueueId).lean()
    : null;

  if (!queueEntry) {
    throw new AppError('No queue entry found for this appointment', 404, ERROR_CODES.NOT_FOUND);
  }

  const metrics = await computeQueueMetricsForDoctorDate(
    appointment.doctorId._id,
    queueEntry.queueDate,
    queueEntry._id
  );

  return {
    appointmentId: appointment.appointmentId,
    appointmentStatus: appointment.status,
    queueDate: queueEntry.queueDate,
    timezone: appointment.timezone,
    tokenCode: queueEntry.tokenCode,
    tokenNumber: queueEntry.tokenNumber,
    queueStatus: queueEntry.status,
    isRequeued: Boolean(queueEntry.isRequeued),
    currentTokenConsulting: metrics.currentConsulting ? metrics.currentConsulting.tokenCode : null,
    queuePosition: metrics.targetMetrics.queuePosition,
    patientsAhead: metrics.targetMetrics.patientsAhead,
    estimatedWaitMinutes: metrics.targetMetrics.estimatedWaitMinutes,
    gracePeriodMinutes: metrics.gracePeriodMinutes,
  };
}

async function callNextPatient(doctorId, dateInput, actor, meta = {}) {
  assertDoctorOrAdminAccess(actor, doctorId);
  const queueDate = dateInput || getLocalDateString(new Date(), env.DEFAULT_TIMEZONE);

  const session = await mongoose.startSession();
  let calledEntry;
  let patientUserId;
  let appointmentCode;

  try {
    await session.withTransaction(async () => {
      const currentlyConsulting = await Queue.findOne({
        doctorId,
        queueDate,
        status: QUEUE_STATUS.CONSULTING,
      }).session(session);

      if (currentlyConsulting) {
        throw new AppError(
          `Patient ${currentlyConsulting.tokenCode} is currently in consultation. Complete or update it first.`,
          409,
          ERROR_CODES.DOCTOR_ALREADY_CONSULTING
        );
      }

      const waitingEntries = await Queue.find({
        doctorId,
        queueDate,
        status: QUEUE_STATUS.WAITING,
      }).session(session);

      if (waitingEntries.length === 0) {
        throw new AppError('No waiting patients in the queue for this date', 404, ERROR_CODES.NOT_FOUND);
      }

      const nextEntry = sortWaitingEntries(waitingEntries)[0];
      const now = new Date();

      nextEntry.status = QUEUE_STATUS.CONSULTING;
      nextEntry.calledAt = now;
      nextEntry.startedAt = now;
      await nextEntry.save({ session });

      const appointment = await Appointment.findByIdAndUpdate(
        nextEntry.appointmentId,
        { status: APPOINTMENT_STATUS.CONSULTING },
        { returnDocument: 'after', session }
      );
      appointmentCode = appointment ? appointment.appointmentId : null;

      const patient = await Patient.findById(nextEntry.patientId).select('userId').session(session).lean();
      patientUserId = patient ? patient.userId : null;

      if (patientUserId) {
        await createNotification({
          userId: patientUserId,
          type: 'QUEUE_CALLED',
          title: `Token ${nextEntry.tokenCode} Called`,
          message: `Please proceed for your consultation (${appointmentCode || ''}).`,
          metadata: {
            tokenCode: nextEntry.tokenCode,
            appointmentId: appointmentCode,
            queueDate,
          },
          session,
        });
      }

      await writeAuditLog({
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'QUEUE_CALLED_NEXT',
        resourceType: 'Queue',
        resourceId: nextEntry._id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { tokenCode: nextEntry.tokenCode, doctorId: String(doctorId), queueDate },
        session,
      });

      calledEntry = nextEntry;
    });
  } catch (err) {
    if (err && err.code === 11000 && String(err.message).includes('uniq_consulting_per_doctor_date')) {
      throw new AppError(
        'Another patient is already in consultation for this doctor on this date',
        409,
        ERROR_CODES.DOCTOR_ALREADY_CONSULTING
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }

  return formatQueueEntry(calledEntry);
}

async function updateQueueStatus(queueId, { status, notes = '', bypassGracePeriod = false }, actor, meta = {}) {
  const session = await mongoose.startSession();
  let updatedEntry;

  try {
    await session.withTransaction(async () => {
      const queueEntry = await Queue.findById(queueId).session(session);
      if (!queueEntry) {
        throw new AppError('Queue entry not found', 404, ERROR_CODES.NOT_FOUND);
      }

      assertDoctorOrAdminAccess(actor, queueEntry.doctorId);

      // Dedicated endpoint enforces re-queue semantics (isRequeued/requeuedAt)
      if (queueEntry.status === QUEUE_STATUS.MISSED && status === QUEUE_STATUS.WAITING) {
        throw new AppError(
          'Use POST /queues/:queueId/requeue to re-queue a missed patient',
          409,
          ERROR_CODES.INVALID_QUEUE_TRANSITION
        );
      }

      const allowed = ALLOWED_QUEUE_TRANSITIONS[queueEntry.status] || [];
      if (!allowed.includes(status)) {
        throw new AppError(
          `Cannot transition queue status from "${queueEntry.status}" to "${status}"`,
          409,
          ERROR_CODES.INVALID_QUEUE_TRANSITION
        );
      }

      const now = new Date();

      if (status === QUEUE_STATUS.MISSED && queueEntry.status === QUEUE_STATUS.WAITING && !bypassGracePeriod) {
        const graceMs = env.QUEUE_GRACE_PERIOD_MINUTES * 60 * 1000;
        const graceEnd = new Date(queueEntry.startAt.getTime() + graceMs);
        if (now.getTime() < graceEnd.getTime()) {
          throw new AppError(
            `Grace period (${env.QUEUE_GRACE_PERIOD_MINUTES} mins) has not elapsed yet. Earliest mark-missed time: ${graceEnd.toISOString()}`,
            409,
            ERROR_CODES.CONFLICT
          );
        }
      }

      if (status === QUEUE_STATUS.CONSULTING) {
        const existingConsulting = await Queue.findOne({
          doctorId: queueEntry.doctorId,
          queueDate: queueEntry.queueDate,
          status: QUEUE_STATUS.CONSULTING,
          _id: { $ne: queueEntry._id },
        }).session(session);
        if (existingConsulting) {
          throw new AppError(
            `Patient ${existingConsulting.tokenCode} is already in consultation`,
            409,
            ERROR_CODES.DOCTOR_ALREADY_CONSULTING
          );
        }
        queueEntry.calledAt = queueEntry.calledAt || now;
        queueEntry.startedAt = queueEntry.startedAt || now;
      }

      if (status === QUEUE_STATUS.COMPLETED) {
        queueEntry.completedAt = now;
      } else if (status === QUEUE_STATUS.MISSED) {
        queueEntry.missedAt = now;
      } else if (status === QUEUE_STATUS.CANCELLED) {
        queueEntry.cancelledAt = now;
        // Decrement capacityUsedCount ONLY on cancellation (guarded >= 0)
        await QueueCounter.findOneAndUpdate(
          {
            doctorId: queueEntry.doctorId,
            queueDate: queueEntry.queueDate,
            capacityUsedCount: { $gt: 0 },
          },
          { $inc: { capacityUsedCount: -1 } },
          { session }
        );
      }

      queueEntry.status = status;
      if (notes) queueEntry.notes = notes;
      await queueEntry.save({ session });

      // Keep parent Appointment status synchronized (completed/missed keep capacityUsedCount unchanged!)
      const apptStatusMap = {
        [QUEUE_STATUS.CONSULTING]: APPOINTMENT_STATUS.CONSULTING,
        [QUEUE_STATUS.COMPLETED]: APPOINTMENT_STATUS.COMPLETED,
        [QUEUE_STATUS.MISSED]: APPOINTMENT_STATUS.MISSED,
        [QUEUE_STATUS.CANCELLED]: APPOINTMENT_STATUS.CANCELLED,
      };
      const apptUpdate = { status: apptStatusMap[status] };
      if (status === QUEUE_STATUS.CANCELLED) {
        apptUpdate.cancelledAt = now;
        apptUpdate.cancelledBy = actor.id;
        if (notes) apptUpdate.cancellationReason = notes;
      }

      const appointment = await Appointment.findByIdAndUpdate(
        queueEntry.appointmentId,
        apptUpdate,
        { returnDocument: 'after', session }
      );

      const patient = await Patient.findById(queueEntry.patientId).select('userId').session(session).lean();
      if (patient) {
        const notifMap = {
          [QUEUE_STATUS.CONSULTING]: {
            type: 'QUEUE_CALLED',
            title: `Token ${queueEntry.tokenCode} Consulting`,
            message: `Your consultation for ${appointment ? appointment.appointmentId : ''} has started.`,
          },
          [QUEUE_STATUS.COMPLETED]: {
            type: 'CONSULTATION_COMPLETED',
            title: 'Consultation Completed',
            message: `Your consultation for token ${queueEntry.tokenCode} is complete.`,
          },
          [QUEUE_STATUS.MISSED]: {
            type: 'QUEUE_MISSED',
            title: `Token ${queueEntry.tokenCode} Marked Missed`,
            message: 'Please contact your doctor or desk if you have arrived late to be re-queued.',
          },
          [QUEUE_STATUS.CANCELLED]: {
            type: 'APPOINTMENT_CANCELLED',
            title: `Token ${queueEntry.tokenCode} Cancelled`,
            message: `Your appointment ${appointment ? appointment.appointmentId : ''} has been cancelled.`,
          },
        };
        const info = notifMap[status];
        if (info) {
          await createNotification({
            userId: patient.userId,
            ...info,
            metadata: { tokenCode: queueEntry.tokenCode, queueDate: queueEntry.queueDate },
            session,
          });
        }
      }

      await writeAuditLog({
        actorUserId: actor.id,
        actorRole: actor.role,
        action: `QUEUE_STATUS_${status.toUpperCase()}`,
        resourceType: 'Queue',
        resourceId: queueEntry._id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { tokenCode: queueEntry.tokenCode, status },
        session,
      });

      updatedEntry = queueEntry;
    });
  } finally {
    await session.endSession();
  }

  return formatQueueEntry(updatedEntry);
}

/**
 * Re-queues a missed patient with the SAME MQxxx token at the back of the waiting queue.
 * capacityUsedCount and lastTokenNumber remain unchanged.
 */
async function requeueMissedPatient(queueId, { notes = '' }, actor, meta = {}) {
  const session = await mongoose.startSession();
  let updatedEntry;

  try {
    await session.withTransaction(async () => {
      const queueEntry = await Queue.findById(queueId).session(session);
      if (!queueEntry) {
        throw new AppError('Queue entry not found', 404, ERROR_CODES.NOT_FOUND);
      }

      assertDoctorOrAdminAccess(actor, queueEntry.doctorId);

      if (queueEntry.status !== QUEUE_STATUS.MISSED) {
        throw new AppError(
          `Only missed queue entries can be re-queued (current status: "${queueEntry.status}")`,
          409,
          ERROR_CODES.INVALID_QUEUE_TRANSITION
        );
      }

      const now = new Date();
      queueEntry.status = QUEUE_STATUS.WAITING;
      queueEntry.isRequeued = true;
      queueEntry.requeuedAt = now;
      if (notes) queueEntry.notes = notes;
      await queueEntry.save({ session });

      await Appointment.findByIdAndUpdate(
        queueEntry.appointmentId,
        { status: APPOINTMENT_STATUS.SCHEDULED },
        { session }
      );

      const patient = await Patient.findById(queueEntry.patientId).select('userId').session(session).lean();
      if (patient) {
        await createNotification({
          userId: patient.userId,
          type: 'QUEUE_REQUEUED',
          title: `Token ${queueEntry.tokenCode} Re-Queued`,
          message: 'You have been placed back into the waiting queue with your original token.',
          metadata: { tokenCode: queueEntry.tokenCode, queueDate: queueEntry.queueDate },
          session,
        });
      }

      await writeAuditLog({
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'QUEUE_REQUEUED',
        resourceType: 'Queue',
        resourceId: queueEntry._id,
        requestId: meta.requestId,
        ipAddress: meta.ipAddress,
        metadata: { tokenCode: queueEntry.tokenCode },
        session,
      });

      updatedEntry = queueEntry;
    });
  } finally {
    await session.endSession();
  }

  const metrics = await computeQueueMetricsForDoctorDate(
    updatedEntry.doctorId,
    updatedEntry.queueDate,
    updatedEntry._id
  );

  return formatQueueEntry(updatedEntry, metrics.targetMetrics);
}

module.exports = {
  sortWaitingEntries,
  computeQueueMetricsForDoctorDate,
  getDoctorQueue,
  getMyQueueStatus,
  callNextPatient,
  updateQueueStatus,
  requeueMissedPatient,
};
