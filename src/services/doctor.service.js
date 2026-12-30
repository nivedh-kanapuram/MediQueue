'use strict';

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const {
  ROLES,
  ERROR_CODES,
  ACTIVE_APPOINTMENT_STATUSES,
} = require('../config/constants');
const { env } = require('../config/env');
const { generateEntityCode, escapeRegex } = require('../utils/idGenerator');
const { getLocalDateString, localDateTimeToUtc, formatTime12Hour } = require('../utils/timezone');
const { writeAuditLog } = require('../utils/audit');
const {
  User,
  Doctor,
  Department,
  Appointment,
  QueueCounter,
} = require('../models');

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(totalMins) {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getDayOfWeekForLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function assertScheduleHasNoOverlaps(weeklySchedule) {
  const byDay = new Map();
  for (const window of weeklySchedule) {
    if (!byDay.has(window.dayOfWeek)) {
      byDay.set(window.dayOfWeek, []);
    }
    byDay.get(window.dayOfWeek).push({
      start: toMinutes(window.startTime),
      end: toMinutes(window.endTime),
      label: `${window.startTime}-${window.endTime}`,
    });
  }

  for (const [day, windows] of byDay.entries()) {
    windows.sort((a, b) => a.start - b.start);
    for (let i = 1; i < windows.length; i += 1) {
      if (windows[i].start < windows[i - 1].end) {
        throw new AppError(
          `Overlapping schedule windows on dayOfWeek=${day}: ${windows[i - 1].label} and ${windows[i].label}`,
          422,
          ERROR_CODES.VALIDATION_ERROR
        );
      }
    }
  }
}

function assertCanManageDoctor(actor, doctorDoc) {
  if (actor.role === ROLES.ADMIN) {
    return;
  }
  if (actor.role === ROLES.DOCTOR && String(doctorDoc._id) === String(actor.doctorId)) {
    return;
  }
  throw new AppError(
    'You do not have permission to manage this doctor profile',
    403,
    ERROR_CODES.FORBIDDEN
  );
}

function formatDoctor(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    doctorCode: obj.doctorCode,
    specialization: obj.specialization,
    qualifications: obj.qualifications,
    experienceYears: obj.experienceYears,
    consultationFee: obj.consultationFee,
    avgConsultationMinutes: obj.avgConsultationMinutes,
    maxDailyPatients: obj.maxDailyPatients,
    weeklySchedule: obj.weeklySchedule,
    blockedDates: obj.blockedDates,
    isAvailable: obj.isAvailable,
    isActive: obj.isActive,
    user: obj.userId && typeof obj.userId === 'object'
      ? {
          id: String(obj.userId._id),
          fullName: obj.userId.fullName,
          email: obj.userId.email,
          phone: obj.userId.phone,
        }
      : String(obj.userId),
    department: obj.departmentId && typeof obj.departmentId === 'object'
      ? {
          id: String(obj.departmentId._id),
          code: obj.departmentId.code,
          name: obj.departmentId.name,
          floor: obj.departmentId.floor,
        }
      : String(obj.departmentId),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

async function createDoctor(payload, actor, meta = {}) {
  const department = await Department.findOne({
    _id: payload.departmentId,
    isActive: true,
    deletedAt: null,
  }).lean();
  if (!department) {
    throw new AppError('Active department not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const existingUser = await User.findOne({ email: payload.email }).lean();
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409, ERROR_CODES.CONFLICT);
  }

  assertScheduleHasNoOverlaps(payload.weeklySchedule);

  const passwordHash = await bcrypt.hash(payload.password, env.BCRYPT_SALT_ROUNDS);
  const session = await mongoose.startSession();
  let createdDoctorId;

  try {
    await session.withTransaction(async () => {
      const [user] = await User.create(
        [
          {
            fullName: payload.fullName,
            email: payload.email,
            phone: payload.phone || null,
            passwordHash,
            role: ROLES.DOCTOR,
            isActive: true,
          },
        ],
        { session }
      );

      const [doctor] = await Doctor.create(
        [
          {
            userId: user._id,
            doctorCode: generateEntityCode('DOC'),
            departmentId: department._id,
            specialization: payload.specialization,
            qualifications: payload.qualifications,
            experienceYears: payload.experienceYears,
            consultationFee: payload.consultationFee,
            avgConsultationMinutes: payload.avgConsultationMinutes,
            maxDailyPatients: payload.maxDailyPatients,
            weeklySchedule: payload.weeklySchedule,
            isAvailable: payload.isAvailable,
            isActive: true,
          },
        ],
        { session }
      );

      createdDoctorId = doctor._id;
    });
  } finally {
    await session.endSession();
  }

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_CREATED',
    resourceType: 'Doctor',
    resourceId: createdDoctorId,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { departmentCode: department.code },
  });

  return getDoctorById(createdDoctorId);
}

async function listDoctors({
  departmentId,
  departmentCode,
  specialization,
  isAvailable,
  minFee,
  maxFee,
  search,
  sortBy = 'createdAt',
  order = 'desc',
  page = 1,
  limit = 10,
}) {
  const filter = { isActive: true, deletedAt: null };

  if (departmentId) {
    filter.departmentId = departmentId;
  } else if (departmentCode) {
    const dept = await Department.findOne({ code: departmentCode, deletedAt: null })
      .select('_id')
      .lean();
    if (!dept) {
      return {
        items: [],
        meta: { page, limit, total: 0, totalPages: 1 },
      };
    }
    filter.departmentId = dept._id;
  }

  if (specialization) {
    filter.specialization = { $regex: escapeRegex(specialization), $options: 'i' };
  }
  if (isAvailable !== undefined) {
    filter.isAvailable = isAvailable;
  }
  if (minFee !== undefined || maxFee !== undefined) {
    filter.consultationFee = {};
    if (minFee !== undefined) filter.consultationFee.$gte = minFee;
    if (maxFee !== undefined) filter.consultationFee.$lte = maxFee;
  }
  if (search) {
    const safe = escapeRegex(search);
    const matchingUsers = await User.find({
      role: ROLES.DOCTOR,
      deletedAt: null,
      fullName: { $regex: safe, $options: 'i' },
    })
      .select('_id')
      .lean();
    const userIds = matchingUsers.map((u) => u._id);

    filter.$or = [
      { specialization: { $regex: safe, $options: 'i' } },
      { doctorCode: { $regex: safe, $options: 'i' } },
      ...(userIds.length > 0 ? [{ userId: { $in: userIds } }] : []),
    ];
  }

  const sortDirection = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [doctors, total] = await Promise.all([
    Doctor.find(filter)
      .populate('userId', 'fullName email phone')
      .populate('departmentId', 'code name floor')
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(limit),
    Doctor.countDocuments(filter),
  ]);

  return {
    items: doctors.map(formatDoctor),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

async function getDoctorById(id) {
  const doctor = await Doctor.findOne({ _id: id, deletedAt: null })
    .populate('userId', 'fullName email phone')
    .populate('departmentId', 'code name floor');
  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }
  return formatDoctor(doctor);
}

async function updateDoctor(id, updates, actor, meta = {}) {
  const doctor = await Doctor.findOne({ _id: id, deletedAt: null });
  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  assertCanManageDoctor(actor, doctor);

  // Doctors cannot reassign their own department or reactivate/deactivate themselves
  if (actor.role !== ROLES.ADMIN && (updates.departmentId !== undefined || updates.isActive !== undefined)) {
    throw new AppError(
      'Only administrators can change department assignment or active status',
      403,
      ERROR_CODES.FORBIDDEN
    );
  }

  if (updates.departmentId) {
    const dept = await Department.findOne({
      _id: updates.departmentId,
      isActive: true,
      deletedAt: null,
    }).lean();
    if (!dept) {
      throw new AppError('Active department not found', 404, ERROR_CODES.NOT_FOUND);
    }
  }

  Object.assign(doctor, updates);
  await doctor.save();

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_UPDATED',
    resourceType: 'Doctor',
    resourceId: doctor._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { updatedFields: Object.keys(updates) },
  });

  return getDoctorById(doctor._id);
}

async function updateDoctorSchedule(id, weeklySchedule, actor, meta = {}) {
  const doctor = await Doctor.findOne({ _id: id, deletedAt: null });
  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  assertCanManageDoctor(actor, doctor);
  assertScheduleHasNoOverlaps(weeklySchedule);

  doctor.weeklySchedule = weeklySchedule;
  await doctor.save();

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_SCHEDULE_UPDATED',
    resourceType: 'Doctor',
    resourceId: doctor._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });

  return getDoctorById(doctor._id);
}

async function addBlockedDate(id, { date, reason }, actor, meta = {}) {
  const doctor = await Doctor.findOne({ _id: id, deletedAt: null });
  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  assertCanManageDoctor(actor, doctor);

  if (doctor.blockedDates.some((b) => b.date === date)) {
    throw new AppError(`Date ${date} is already blocked`, 409, ERROR_CODES.CONFLICT);
  }

  doctor.blockedDates.push({ date, reason });
  await doctor.save();

  const affectedAppointmentsCount = await Appointment.countDocuments({
    doctorId: doctor._id,
    queueDate: date,
    status: { $in: ACTIVE_APPOINTMENT_STATUSES },
  });

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_DATE_BLOCKED',
    resourceType: 'Doctor',
    resourceId: doctor._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { date, reason, affectedAppointmentsCount },
  });

  return {
    doctor: await getDoctorById(doctor._id),
    affectedAppointmentsCount,
  };
}

async function removeBlockedDate(id, date, actor, meta = {}) {
  const doctor = await Doctor.findOne({ _id: id, deletedAt: null });
  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  assertCanManageDoctor(actor, doctor);

  const beforeLen = doctor.blockedDates.length;
  doctor.blockedDates = doctor.blockedDates.filter((b) => b.date !== date);
  if (doctor.blockedDates.length === beforeLen) {
    throw new AppError(`Date ${date} is not currently blocked`, 404, ERROR_CODES.NOT_FOUND);
  }
  await doctor.save();

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_DATE_UNBLOCKED',
    resourceType: 'Doctor',
    resourceId: doctor._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { date },
  });

  return getDoctorById(doctor._id);
}

async function deleteDoctor(id, actor, meta = {}) {
  const doctor = await Doctor.findOne({ _id: id, deletedAt: null });
  if (!doctor) {
    throw new AppError('Doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      doctor.isActive = false;
      doctor.isAvailable = false;
      doctor.deletedAt = new Date();
      await doctor.save({ session });

      await User.findByIdAndUpdate(
        doctor.userId,
        { isActive: false, $inc: { tokenVersion: 1 } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_DELETED',
    resourceType: 'Doctor',
    resourceId: doctor._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });
}

/**
 * Computes real-time slot availability & capacity breakdown for a doctor on a given date
 * in the hospital timezone (Asia/Kolkata by default).
 */
async function getDoctorAvailability(id, dateQuery) {
  const doctor = await Doctor.findOne({ _id: id, isActive: true, deletedAt: null })
    .populate('userId', 'fullName')
    .populate('departmentId', 'code name isActive');

  if (!doctor) {
    throw new AppError('Active doctor not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const timezone = env.DEFAULT_TIMEZONE;
  const now = new Date();
  const queueDate = dateQuery || getLocalDateString(now, timezone);
  const dayOfWeek = getDayOfWeekForLocalDate(queueDate);

  const [counter, activeAppointments] = await Promise.all([
    QueueCounter.findOne({ doctorId: doctor._id, queueDate }).lean(),
    Appointment.find({
      doctorId: doctor._id,
      queueDate,
      status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    })
      .select('startAt endAt status')
      .lean(),
  ]);

  const totalTokensIssued = counter ? counter.lastTokenNumber : 0;
  const capacityUsed = counter ? counter.capacityUsedCount : 0;
  const remainingCapacity = Math.max(0, doctor.maxDailyPatients - capacityUsed);
  const currentlyActive = activeAppointments.length;

  const capacity = {
    maxDailyPatients: doctor.maxDailyPatients,
    totalTokensIssued,
    capacityUsed,
    remainingCapacity,
    currentlyActive,
  };

  const blockedEntry = doctor.blockedDates.find((b) => b.date === queueDate);
  if (!doctor.departmentId || !doctor.departmentId.isActive) {
    return { doctorId: String(doctor._id), queueDate, timezone, isBookable: false, reason: 'Department is inactive', capacity, slots: [] };
  }
  if (!doctor.isAvailable) {
    return { doctorId: String(doctor._id), queueDate, timezone, isBookable: false, reason: 'Doctor is currently unavailable', capacity, slots: [] };
  }
  if (blockedEntry) {
    return { doctorId: String(doctor._id), queueDate, timezone, isBookable: false, reason: blockedEntry.reason, capacity, slots: [] };
  }

  const windows = doctor.weeklySchedule
    .filter((w) => w.dayOfWeek === dayOfWeek)
    .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));

  if (windows.length === 0) {
    return { doctorId: String(doctor._id), queueDate, timezone, isBookable: false, reason: 'No consultation hours scheduled for this day', capacity, slots: [] };
  }

  const slots = [];
  for (const w of windows) {
    const startMin = toMinutes(w.startTime);
    const endMin = toMinutes(w.endTime);
    const step = w.slotDurationMinutes || doctor.avgConsultationMinutes || 15;

    for (let cursor = startMin; cursor + step <= endMin; cursor += step) {
      const startTime = fromMinutes(cursor);
      const endTime = fromMinutes(cursor + step);
      const startAt = localDateTimeToUtc(queueDate, startTime, timezone);
      const endAt = localDateTimeToUtc(queueDate, endTime, timezone);

      const isPast = startAt.getTime() <= now.getTime();
      const overlapsBooking = activeAppointments.some(
        (appt) => appt.startAt.getTime() < endAt.getTime() && appt.endAt.getTime() > startAt.getTime()
      );

      let slotAvailable = true;
      let reason = null;
      if (isPast) {
        slotAvailable = false;
        reason = 'PAST_SLOT';
      } else if (overlapsBooking) {
        slotAvailable = false;
        reason = 'BOOKED';
      } else if (remainingCapacity === 0) {
        slotAvailable = false;
        reason = 'DAILY_LIMIT_REACHED';
      }

      slots.push({
        startTime,
        endTime,
        displayStartTime: formatTime12Hour(startTime),
        displayEndTime: formatTime12Hour(endTime),
        session: toMinutes(startTime) < 13 * 60 ? 'morning' : 'evening',
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        isAvailable: slotAvailable,
        ...(reason ? { reason } : {}),
      });
    }
  }

  return {
    doctorId: String(doctor._id),
    doctorName: doctor.userId ? doctor.userId.fullName : null,
    department: doctor.departmentId ? { code: doctor.departmentId.code, name: doctor.departmentId.name } : null,
    queueDate,
    timezone,
    isBookable: remainingCapacity > 0 && slots.some((s) => s.isAvailable),
    capacity,
    slots,
  };
}

module.exports = {
  getDayOfWeekForLocalDate,
  toMinutes,
  createDoctor,
  listDoctors,
  getDoctorById,
  updateDoctor,
  updateDoctorSchedule,
  addBlockedDate,
  removeBlockedDate,
  deleteDoctor,
  getDoctorAvailability,
};
