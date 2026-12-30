'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const {
  ROLES,
  ERROR_CODES,
  QUEUE_STATUS,
  APPOINTMENT_STATUS,
  ACTIVE_APPOINTMENT_STATUSES,
  TOKEN_PREFIX,
} = require('../config/constants');
const { env } = require('../config/env');
const { localDateTimeToUtc, formatLocalTime } = require('../utils/timezone');
const { generateAppointmentId, formatTokenCode } = require('../utils/idGenerator');
const { writeAuditLog } = require('../utils/audit');
const { createNotification } = require('../utils/notify');
const { getDayOfWeekForLocalDate, toMinutes } = require('./doctor.service');
const { computeQueueMetricsForDoctorDate } = require('./queue.service');
const {
  Appointment,
  Queue,
  QueueCounter,
  Doctor,
  Department,
  Patient,
} = require('../models');

function formatAppointment(doc, extra = {}) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    appointmentId: obj.appointmentId,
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
    doctor:
      obj.doctorId && typeof obj.doctorId === 'object'
        ? {
            id: String(obj.doctorId._id),
            doctorCode: obj.doctorId.doctorCode,
            specialization: obj.doctorId.specialization,
            fullName:
              obj.doctorId.userId && typeof obj.doctorId.userId === 'object'
                ? obj.doctorId.userId.fullName
                : undefined,
          }
        : String(obj.doctorId),
    department:
      obj.departmentId && typeof obj.departmentId === 'object'
        ? {
            id: String(obj.departmentId._id),
            code: obj.departmentId.code,
            name: obj.departmentId.name,
          }
        : String(obj.departmentId),
    queueDate: obj.queueDate,
    timezone: obj.timezone,
    startAt: obj.startAt,
    endAt: obj.endAt,
    localStartTime: formatLocalTime(new Date(obj.startAt), obj.timezone),
    localEndTime: formatLocalTime(new Date(obj.endAt), obj.timezone),
    reason: obj.reason,
    status: obj.status,
    currentQueue:
      obj.currentQueueId && typeof obj.currentQueueId === 'object'
        ? {
            id: String(obj.currentQueueId._id),
            tokenCode: obj.currentQueueId.tokenCode,
            tokenNumber: obj.currentQueueId.tokenNumber,
            status: obj.currentQueueId.status,
            isRequeued: Boolean(obj.currentQueueId.isRequeued),
          }
        : obj.currentQueueId
          ? String(obj.currentQueueId)
          : null,
    rescheduleCount: obj.rescheduleCount || 0,
    rescheduleHistory: obj.rescheduleHistory || [],
    cancelledAt: obj.cancelledAt,
    cancellationReason: obj.cancellationReason,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    ...extra,
  };
}

/**
 * Validates that (queueDate, startTime, endTime) falls inside the doctor's weekly
 * schedule window, the doctor/department are active, the date isn't blocked,
 * and the slot is in the future.
 */
async function resolveAndValidateSlot({ doctorId, queueDate, startTime, endTime, timezone }, session) {
  const doctor = await Doctor.findOne({ _id: doctorId, isActive: true, deletedAt: null }).session(session);
  if (!doctor) {
    throw new AppError('Active doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }
  if (!doctor.isAvailable) {
    throw new AppError('Doctor is currently unavailable for bookings', 409, ERROR_CODES.CONFLICT);
  }

  const department = await Department.findOne({
    _id: doctor.departmentId,
    isActive: true,
    deletedAt: null,
  }).session(session);
  if (!department) {
    throw new AppError('Doctor department is inactive', 409, ERROR_CODES.CONFLICT);
  }

  const blocked = doctor.blockedDates.find((b) => b.date === queueDate);
  if (blocked) {
    throw new AppError(`Doctor is unavailable on ${queueDate}: ${blocked.reason}`, 409, ERROR_CODES.CONFLICT);
  }

  const dayOfWeek = getDayOfWeekForLocalDate(queueDate);
  const startMin = toMinutes(startTime);
  const matchingWindow = doctor.weeklySchedule.find(
    (w) => w.dayOfWeek === dayOfWeek && startMin >= toMinutes(w.startTime) && startMin < toMinutes(w.endTime)
  );
  if (!matchingWindow) {
    throw new AppError(
      `Requested slot ${queueDate} ${startTime} is outside the doctor's consultation hours`,
      422,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  const resolvedEndTime =
    endTime ||
    (() => {
      const duration = matchingWindow.slotDurationMinutes || doctor.avgConsultationMinutes || 15;
      const total = startMin + duration;
      const hh = String(Math.floor(total / 60)).padStart(2, '0');
      const mm = String(total % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    })();

  if (toMinutes(resolvedEndTime) > toMinutes(matchingWindow.endTime)) {
    throw new AppError(
      `Requested slot ${startTime}-${resolvedEndTime} extends beyond doctor's window (${matchingWindow.startTime}-${matchingWindow.endTime})`,
      422,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  let startAt;
  let endAt;
  try {
    startAt = localDateTimeToUtc(queueDate, startTime, timezone);
    endAt = localDateTimeToUtc(queueDate, resolvedEndTime, timezone);
  } catch (err) {
    throw new AppError(err.message, 422, ERROR_CODES.VALIDATION_ERROR);
  }

  if (endAt.getTime() <= startAt.getTime()) {
    throw new AppError('endTime must be later than startTime', 422, ERROR_CODES.VALIDATION_ERROR);
  }

  if (startAt.getTime() <= Date.now()) {
    throw new AppError('Cannot book or reschedule an appointment in the past', 422, ERROR_CODES.VALIDATION_ERROR);
  }

  return { doctor, department, startAt, endAt };
}

/**
 * Checks doctor & patient interval overlaps (startAt < new.endAt AND endAt > new.startAt)
 * inside the active Atlas transaction.
 */
async function assertNoOverlaps({ doctorId, patientId, startAt, endAt, excludeAppointmentId = null }, session) {
  const baseFilter = {
    status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    startAt: { $lt: endAt },
    endAt: { $gt: startAt },
  };
  if (excludeAppointmentId) {
    baseFilter._id = { $ne: excludeAppointmentId };
  }

  const [doctorConflict, patientConflict] = await Promise.all([
    Appointment.findOne({ ...baseFilter, doctorId }).select('appointmentId startAt endAt').session(session).lean(),
    Appointment.findOne({ ...baseFilter, patientId }).select('appointmentId startAt endAt').session(session).lean(),
  ]);

  if (doctorConflict) {
    const isExact =
      doctorConflict.startAt.getTime() === startAt.getTime() &&
      doctorConflict.endAt.getTime() === endAt.getTime();
    throw new AppError(
      isExact
        ? 'This doctor time slot is already booked'
        : 'Doctor has an overlapping appointment during this time',
      409,
      isExact ? ERROR_CODES.DUPLICATE_SLOT : ERROR_CODES.DOCTOR_OVERLAP
    );
  }

  if (patientConflict) {
    const isExact =
      patientConflict.startAt.getTime() === startAt.getTime() &&
      patientConflict.endAt.getTime() === endAt.getTime();
    throw new AppError(
      isExact
        ? 'Patient already has an appointment booked at this exact time'
        : 'Patient already has an overlapping appointment with another or same doctor',
      409,
      isExact ? ERROR_CODES.DUPLICATE_SLOT : ERROR_CODES.PATIENT_OVERLAP
    );
  }
}

function mapTransactionConflict(err) {
  if (err && err.code === 11000) {
    const msg = String(err.message);
    if (msg.includes('uniq_active_doctor_slot') || msg.includes('uniq_active_patient_slot')) {
      return new AppError('This time slot is already booked', 409, ERROR_CODES.DUPLICATE_SLOT);
    }
    if (msg.includes('uniq_doctor_date_token')) {
      return new AppError('Concurrent token conflict. Please retry.', 409, ERROR_CODES.CONFLICT);
    }
    return new AppError('Duplicate booking conflict detected', 409, ERROR_CODES.CONFLICT);
  }
  return err;
}

/**
 * Retries transient MongoDB Atlas write-conflict errors (happens cleanly when two
 * simultaneous transactions touch the same QueueCounter or Patient write-fence).
 */
async function runWithRetry(workFn, maxRetries = 4) {
  let attempt = 0;
  while (true) {
    attempt += 1;
    const session = await mongoose.startSession();
    try {
      let output;
      await session.withTransaction(async () => {
        output = await workFn(session);
      });
      return output;
    } catch (err) {
      const isTransient =
        err &&
        ((typeof err.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) ||
          err.code === 112 || // WriteConflict
          err.code === 251);
      if (isTransient && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 25 * attempt));
        continue;
      }
      throw mapTransactionConflict(err);
    } finally {
      await session.endSession();
    }
  }
}

/**
 * Books an appointment AND generates its immutable booking-time MQxxx queue token
 * atomically in one MongoDB Atlas transaction.
 */
async function bookAppointment(payload, actor, meta = {}) {
  let targetPatientId;
  if (actor.role === ROLES.PATIENT) {
    if (payload.patientId && String(payload.patientId) !== String(actor.patientId)) {
      throw new AppError('Patients can only book appointments for themselves', 403, ERROR_CODES.FORBIDDEN);
    }
    targetPatientId = actor.patientId;
  } else if (actor.role === ROLES.ADMIN) {
    if (!payload.patientId) {
      throw new AppError('patientId is required when Admin books an appointment', 422, ERROR_CODES.VALIDATION_ERROR);
    }
    targetPatientId = payload.patientId;
  } else {
    throw new AppError('Doctors cannot book patient appointments', 403, ERROR_CODES.FORBIDDEN);
  }

  const timezone = payload.timezone || env.DEFAULT_TIMEZONE;

  const createdIds = await runWithRetry(async (session) => {
    const { doctor, department, startAt, endAt } = await resolveAndValidateSlot(
      {
        doctorId: payload.doctorId,
        queueDate: payload.queueDate,
        startTime: payload.startTime,
        endTime: payload.endTime,
        timezone,
      },
      session
    );

    // Concurrency write-fence on Patient document (serializes simultaneous patient overlap checks)
    const patient = await Patient.findOneAndUpdate(
      { _id: targetPatientId, isActive: true, deletedAt: null },
      { $set: { updatedAt: new Date() } },
      { returnDocument: 'after', session }
    );
    if (!patient) {
      throw new AppError('Active patient not found', 404, ERROR_CODES.NOT_FOUND);
    }

    // Concurrency write-fence & atomic counter increment on (doctorId, queueDate)
    const counter = await QueueCounter.findOneAndUpdate(
      { doctorId: doctor._id, queueDate: payload.queueDate },
      { $inc: { lastTokenNumber: 1, capacityUsedCount: 1 } },
      { upsert: true, returnDocument: 'after', session }
    );

    if (counter.capacityUsedCount > doctor.maxDailyPatients) {
      throw new AppError(
        `Doctor has reached the daily appointment limit (${doctor.maxDailyPatients}) for ${payload.queueDate}`,
        409,
        ERROR_CODES.DAILY_LIMIT_REACHED
      );
    }

    await assertNoOverlaps(
      { doctorId: doctor._id, patientId: patient._id, startAt, endAt },
      session
    );

    const tokenNumber = counter.lastTokenNumber;
    const tokenCode = formatTokenCode(tokenNumber, TOKEN_PREFIX);
    const apptCode = generateAppointmentId(payload.queueDate);

    const [appointment] = await Appointment.create(
      [
        {
          appointmentId: apptCode,
          patientId: patient._id,
          doctorId: doctor._id,
          departmentId: department._id,
          queueDate: payload.queueDate,
          timezone,
          startAt,
          endAt,
          reason: payload.reason || '',
          status: APPOINTMENT_STATUS.SCHEDULED,
        },
      ],
      { session }
    );

    const [queueEntry] = await Queue.create(
      [
        {
          appointmentId: appointment._id,
          doctorId: doctor._id,
          patientId: patient._id,
          departmentId: department._id,
          queueDate: payload.queueDate,
          tokenNumber,
          tokenCode,
          startAt,
          status: QUEUE_STATUS.WAITING,
          isRequeued: false,
        },
      ],
      { session }
    );

    appointment.currentQueueId = queueEntry._id;
    await appointment.save({ session });

    await createNotification({
      userId: patient.userId,
      type: 'APPOINTMENT_BOOKED',
      title: `Appointment Confirmed (${tokenCode})`,
      message: `Booked ${apptCode} for ${payload.queueDate} at ${payload.startTime} (${timezone}). Token: ${tokenCode}.`,
      metadata: {
        appointmentId: apptCode,
        tokenCode,
        queueDate: payload.queueDate,
        doctorId: String(doctor._id),
      },
      session,
    });

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'APPOINTMENT_BOOKED',
      resourceType: 'Appointment',
      resourceId: appointment._id,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      metadata: { appointmentId: apptCode, tokenCode, queueDate: payload.queueDate },
      session,
    });

    return {
      appointmentMongoId: appointment._id,
      queueId: queueEntry._id,
      doctorId: doctor._id,
      queueDate: payload.queueDate,
    };
  });

  const [populated, metrics] = await Promise.all([
    Appointment.findById(createdIds.appointmentMongoId)
      .populate({ path: 'patientId', select: 'patientCode userId', populate: { path: 'userId', select: 'fullName' } })
      .populate({ path: 'doctorId', select: 'doctorCode specialization userId', populate: { path: 'userId', select: 'fullName' } })
      .populate('departmentId', 'code name')
      .populate('currentQueueId', 'tokenCode tokenNumber status isRequeued'),
    computeQueueMetricsForDoctorDate(createdIds.doctorId, createdIds.queueDate, createdIds.queueId),
  ]);

  return formatAppointment(populated, {
    queuePosition: metrics.targetMetrics.queuePosition,
    estimatedWaitMinutes: metrics.targetMetrics.estimatedWaitMinutes,
  });
}

async function listAppointments(query, actor) {
  const filter = {};

  if (actor.role === ROLES.PATIENT) {
    filter.patientId = actor.patientId;
  } else if (actor.role === ROLES.DOCTOR) {
    filter.doctorId = actor.doctorId;
  } else {
    if (query.doctorId) filter.doctorId = query.doctorId;
    if (query.patientId) filter.patientId = query.patientId;
  }

  if (query.departmentId) filter.departmentId = query.departmentId;
  if (query.status) filter.status = query.status;
  if (query.queueDate) {
    filter.queueDate = query.queueDate;
  } else if (query.dateFrom || query.dateTo) {
    filter.queueDate = {};
    if (query.dateFrom) filter.queueDate.$gte = query.dateFrom;
    if (query.dateTo) filter.queueDate.$lte = query.dateTo;
  }

  const sortDirection = query.order === 'desc' ? -1 : 1;
  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .populate({ path: 'patientId', select: 'patientCode userId', populate: { path: 'userId', select: 'fullName' } })
      .populate({ path: 'doctorId', select: 'doctorCode specialization userId', populate: { path: 'userId', select: 'fullName' } })
      .populate('departmentId', 'code name')
      .populate('currentQueueId', 'tokenCode tokenNumber status isRequeued')
      .sort({ [query.sortBy]: sortDirection })
      .skip(skip)
      .limit(query.limit),
    Appointment.countDocuments(filter),
  ]);

  return {
    items: items.map((doc) => formatAppointment(doc)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 1,
    },
  };
}

function assertAppointmentAccess(actor, appointment) {
  if (actor.role === ROLES.ADMIN) return;
  if (actor.role === ROLES.PATIENT && String(appointment.patientId._id || appointment.patientId) === String(actor.patientId)) {
    return;
  }
  if (actor.role === ROLES.DOCTOR && String(appointment.doctorId._id || appointment.doctorId) === String(actor.doctorId)) {
    return;
  }
  throw new AppError('You do not have permission to access this appointment', 403, ERROR_CODES.FORBIDDEN);
}

async function getAppointmentById(id, actor) {
  const appointment = await Appointment.findById(id)
    .populate({ path: 'patientId', select: 'patientCode userId', populate: { path: 'userId', select: 'fullName' } })
    .populate({ path: 'doctorId', select: 'doctorCode specialization userId', populate: { path: 'userId', select: 'fullName' } })
    .populate('departmentId', 'code name')
    .populate('currentQueueId', 'tokenCode tokenNumber status isRequeued');

  if (!appointment) {
    throw new AppError('Appointment not found', 404, ERROR_CODES.NOT_FOUND);
  }

  assertAppointmentAccess(actor, appointment);

  const queueHistory = await Queue.find({ appointmentId: appointment._id })
    .select('tokenCode tokenNumber queueDate status isRequeued startAt createdAt cancelledAt')
    .sort({ createdAt: 1 })
    .lean();

  return formatAppointment(appointment, { queueHistory });
}

/**
 * Reschedules an existing scheduled appointment atomically:
 * - Retains the SAME appointmentId
 * - Marks old queue entry 'cancelled' (token NEVER reused/renumbered)
 * - Releases capacity on old (doctorId, queueDate)
 * - Reserves capacity & increments monotonic token on target (doctorId, queueDate)
 * - Appends snapshot to rescheduleHistory[]
 */
async function rescheduleAppointment(id, payload, actor, meta = {}) {
  const resultInfo = await runWithRetry(async (session) => {
    const appointment = await Appointment.findById(id).session(session);
    if (!appointment) {
      throw new AppError('Appointment not found', 404, ERROR_CODES.NOT_FOUND);
    }

    assertAppointmentAccess(actor, appointment);
    if (actor.role === ROLES.DOCTOR) {
      throw new AppError('Doctors cannot reschedule appointments directly', 403, ERROR_CODES.FORBIDDEN);
    }

    if (appointment.status !== APPOINTMENT_STATUS.SCHEDULED) {
      throw new AppError(
        `Only scheduled appointments can be rescheduled (current status: "${appointment.status}")`,
        409,
        ERROR_CODES.CONFLICT
      );
    }

    const oldQueue = appointment.currentQueueId
      ? await Queue.findById(appointment.currentQueueId).session(session)
      : null;
    if (!oldQueue) {
      throw new AppError('Active queue entry missing for this appointment', 409, ERROR_CODES.CONFLICT);
    }

    const targetDoctorId = payload.doctorId || appointment.doctorId;
    const timezone = payload.timezone || appointment.timezone || env.DEFAULT_TIMEZONE;

    const { doctor, department, startAt, endAt } = await resolveAndValidateSlot(
      {
        doctorId: targetDoctorId,
        queueDate: payload.queueDate,
        startTime: payload.startTime,
        endTime: payload.endTime,
        timezone,
      },
      session
    );

    // Concurrency write-fence on Patient
    const patient = await Patient.findOneAndUpdate(
      { _id: appointment.patientId, isActive: true, deletedAt: null },
      { $set: { updatedAt: new Date() } },
      { returnDocument: 'after', session }
    );
    if (!patient) {
      throw new AppError('Active patient not found', 404, ERROR_CODES.NOT_FOUND);
    }

    const now = new Date();
    const oldDoctorId = appointment.doctorId;
    const oldQueueDate = appointment.queueDate;
    const sameBucket =
      String(oldDoctorId) === String(doctor._id) && oldQueueDate === payload.queueDate;

    // 1. Cancel old queue entry (token retired permanently)
    oldQueue.status = QUEUE_STATUS.CANCELLED;
    oldQueue.cancelledAt = now;
    oldQueue.notes = payload.reason ? `Rescheduled: ${payload.reason}` : 'Rescheduled';
    await oldQueue.save({ session });

    // 2. Update QueueCounters accurately
    let newTokenNumber;
    if (sameBucket) {
      // Net capacityUsedCount change is 0; lastTokenNumber ALWAYS increments (+1)
      const counter = await QueueCounter.findOneAndUpdate(
        { doctorId: doctor._id, queueDate: payload.queueDate },
        { $inc: { lastTokenNumber: 1 } },
        { upsert: true, returnDocument: 'after', session }
      );
      newTokenNumber = counter.lastTokenNumber;
    } else {
      // Release old bucket capacity
      await QueueCounter.findOneAndUpdate(
        { doctorId: oldDoctorId, queueDate: oldQueueDate, capacityUsedCount: { $gt: 0 } },
        { $inc: { capacityUsedCount: -1 } },
        { session }
      );

      // Reserve new bucket capacity + new monotonic token
      const targetCounter = await QueueCounter.findOneAndUpdate(
        { doctorId: doctor._id, queueDate: payload.queueDate },
        { $inc: { lastTokenNumber: 1, capacityUsedCount: 1 } },
        { upsert: true, returnDocument: 'after', session }
      );
      if (targetCounter.capacityUsedCount > doctor.maxDailyPatients) {
        throw new AppError(
          `Target doctor has reached daily limit (${doctor.maxDailyPatients}) for ${payload.queueDate}`,
          409,
          ERROR_CODES.DAILY_LIMIT_REACHED
        );
      }
      newTokenNumber = targetCounter.lastTokenNumber;
    }

    // 3. Check overlaps excluding this appointment itself
    await assertNoOverlaps(
      {
        doctorId: doctor._id,
        patientId: patient._id,
        startAt,
        endAt,
        excludeAppointmentId: appointment._id,
      },
      session
    );

    const newTokenCode = formatTokenCode(newTokenNumber, TOKEN_PREFIX);

    // 4. Create new queue row linked to SAME appointment
    const [newQueue] = await Queue.create(
      [
        {
          appointmentId: appointment._id,
          doctorId: doctor._id,
          patientId: patient._id,
          departmentId: department._id,
          queueDate: payload.queueDate,
          tokenNumber: newTokenNumber,
          tokenCode: newTokenCode,
          startAt,
          status: QUEUE_STATUS.WAITING,
          isRequeued: false,
        },
      ],
      { session }
    );

    // 5. Append rescheduleHistory snapshot while retaining appointmentId
    appointment.rescheduleHistory.push({
      fromQueueDate: oldQueueDate,
      fromStartAt: appointment.startAt,
      fromEndAt: appointment.endAt,
      fromDoctorId: oldDoctorId,
      previousQueueId: oldQueue._id,
      previousTokenCode: oldQueue.tokenCode,
      toQueueDate: payload.queueDate,
      toStartAt: startAt,
      toEndAt: endAt,
      toDoctorId: doctor._id,
      newQueueId: newQueue._id,
      newTokenCode,
      reason: payload.reason || '',
      rescheduledBy: actor.id,
      rescheduledAt: now,
    });

    appointment.doctorId = doctor._id;
    appointment.departmentId = department._id;
    appointment.queueDate = payload.queueDate;
    appointment.timezone = timezone;
    appointment.startAt = startAt;
    appointment.endAt = endAt;
    appointment.currentQueueId = newQueue._id;
    appointment.rescheduleCount = (appointment.rescheduleCount || 0) + 1;
    await appointment.save({ session });

    await createNotification({
      userId: patient.userId,
      type: 'APPOINTMENT_RESCHEDULED',
      title: `Appointment Rescheduled (${newTokenCode})`,
      message: `${appointment.appointmentId} moved to ${payload.queueDate} at ${payload.startTime}. Old token ${oldQueue.tokenCode} cancelled; new token: ${newTokenCode}.`,
      metadata: {
        appointmentId: appointment.appointmentId,
        cancelledToken: oldQueue.tokenCode,
        newToken: newTokenCode,
      },
      session,
    });

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'APPOINTMENT_RESCHEDULED',
      resourceType: 'Appointment',
      resourceId: appointment._id,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      metadata: {
        appointmentId: appointment.appointmentId,
        cancelledToken: oldQueue.tokenCode,
        newToken: newTokenCode,
      },
      session,
    });

    return {
      appointmentMongoId: appointment._id,
      cancelledToken: oldQueue.tokenCode,
      newToken: newTokenCode,
      doctorId: doctor._id,
      queueDate: payload.queueDate,
      newQueueId: newQueue._id,
    };
  });

  const [populated, metrics] = await Promise.all([
    Appointment.findById(resultInfo.appointmentMongoId)
      .populate({ path: 'patientId', select: 'patientCode userId', populate: { path: 'userId', select: 'fullName' } })
      .populate({ path: 'doctorId', select: 'doctorCode specialization userId', populate: { path: 'userId', select: 'fullName' } })
      .populate('departmentId', 'code name')
      .populate('currentQueueId', 'tokenCode tokenNumber status isRequeued'),
    computeQueueMetricsForDoctorDate(resultInfo.doctorId, resultInfo.queueDate, resultInfo.newQueueId),
  ]);

  return formatAppointment(populated, {
    cancelledToken: resultInfo.cancelledToken,
    newToken: resultInfo.newToken,
    queuePosition: metrics.targetMetrics.queuePosition,
    estimatedWaitMinutes: metrics.targetMetrics.estimatedWaitMinutes,
  });
}

async function cancelAppointment(id, { reason = '' }, actor, meta = {}) {
  const cancelledApptId = await runWithRetry(async (session) => {
    const appointment = await Appointment.findById(id).session(session);
    if (!appointment) {
      throw new AppError('Appointment not found', 404, ERROR_CODES.NOT_FOUND);
    }

    assertAppointmentAccess(actor, appointment);

    if (appointment.status !== APPOINTMENT_STATUS.SCHEDULED) {
      throw new AppError(
        `Only scheduled appointments can be cancelled (current status: "${appointment.status}")`,
        409,
        ERROR_CODES.CONFLICT
      );
    }

    const now = new Date();
    let cancelledToken = null;

    if (appointment.currentQueueId) {
      const queueEntry = await Queue.findById(appointment.currentQueueId).session(session);
      if (queueEntry && queueEntry.status === QUEUE_STATUS.WAITING) {
        queueEntry.status = QUEUE_STATUS.CANCELLED;
        queueEntry.cancelledAt = now;
        if (reason) queueEntry.notes = reason;
        await queueEntry.save({ session });
        cancelledToken = queueEntry.tokenCode;
      }
    }

    // Release 1 slot of daily capacity; lastTokenNumber NEVER decrements
    await QueueCounter.findOneAndUpdate(
      {
        doctorId: appointment.doctorId,
        queueDate: appointment.queueDate,
        capacityUsedCount: { $gt: 0 },
      },
      { $inc: { capacityUsedCount: -1 } },
      { session }
    );

    appointment.status = APPOINTMENT_STATUS.CANCELLED;
    appointment.cancelledAt = now;
    appointment.cancelledBy = actor.id;
    appointment.cancellationReason = reason;
    await appointment.save({ session });

    const patient = await Patient.findById(appointment.patientId).select('userId').session(session).lean();
    if (patient) {
      await createNotification({
        userId: patient.userId,
        type: 'APPOINTMENT_CANCELLED',
        title: `Appointment Cancelled (${appointment.appointmentId})`,
        message: `Your appointment ${appointment.appointmentId}${cancelledToken ? ` (token ${cancelledToken})` : ''} has been cancelled.`,
        metadata: { appointmentId: appointment.appointmentId, cancelledToken },
        session,
      });
    }

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'APPOINTMENT_CANCELLED',
      resourceType: 'Appointment',
      resourceId: appointment._id,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      metadata: { appointmentId: appointment.appointmentId, cancelledToken, reason },
      session,
    });

    return appointment._id;
  });

  const populated = await Appointment.findById(cancelledApptId)
    .populate({ path: 'patientId', select: 'patientCode userId', populate: { path: 'userId', select: 'fullName' } })
    .populate({ path: 'doctorId', select: 'doctorCode specialization userId', populate: { path: 'userId', select: 'fullName' } })
    .populate('departmentId', 'code name')
    .populate('currentQueueId', 'tokenCode tokenNumber status isRequeued');

  return formatAppointment(populated);
}

module.exports = {
  bookAppointment,
  listAppointments,
  getAppointmentById,
  rescheduleAppointment,
  cancelAppointment,
};
