'use strict';

const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { ROLES, ERROR_CODES } = require('../config/constants');
const { escapeRegex } = require('../utils/idGenerator');
const { writeAuditLog } = require('../utils/audit');
const { Patient, User, Appointment } = require('../models');

function formatPatient(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    patientCode: obj.patientCode,
    dateOfBirth: obj.dateOfBirth,
    gender: obj.gender,
    bloodGroup: obj.bloodGroup,
    allergies: obj.allergies,
    emergencyContact: obj.emergencyContact,
    address: obj.address,
    isActive: obj.isActive,
    user:
      obj.userId && typeof obj.userId === 'object'
        ? {
            id: String(obj.userId._id),
            fullName: obj.userId.fullName,
            email: obj.userId.email,
            phone: obj.userId.phone,
          }
        : String(obj.userId),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

async function getMyPatientProfile(userId) {
  const patient = await Patient.findOne({ userId, deletedAt: null }).populate(
    'userId',
    'fullName email phone'
  );
  if (!patient) {
    throw new AppError('Patient profile not found', 404, ERROR_CODES.NOT_FOUND);
  }
  return formatPatient(patient);
}

async function applyPatientUpdates(patient, updates) {
  const { fullName, phone, dateOfBirth, ...rest } = updates;
  if (fullName !== undefined || phone !== undefined) {
    const userUpdates = {};
    if (fullName !== undefined) userUpdates.fullName = fullName;
    if (phone !== undefined) userUpdates.phone = phone;
    await User.findByIdAndUpdate(patient.userId, userUpdates);
  }

  if (dateOfBirth !== undefined) {
    patient.dateOfBirth = dateOfBirth ? new Date(`${dateOfBirth}T00:00:00.000Z`) : null;
  }
  Object.assign(patient, rest);
  await patient.save();
}

async function updateMyPatientProfile(userId, updates, actor, meta = {}) {
  const patient = await Patient.findOne({ userId, deletedAt: null });
  if (!patient) {
    throw new AppError('Patient profile not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await applyPatientUpdates(patient, updates);

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'PATIENT_SELF_UPDATED',
    resourceType: 'Patient',
    resourceId: patient._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { updatedFields: Object.keys(updates) },
  });

  return getMyPatientProfile(userId);
}

async function listPatients({ search, bloodGroup, page = 1, limit = 10 }, actor) {
  const filter = { isActive: true, deletedAt: null };

  // Doctors may only view patients who have an appointment assigned to them
  if (actor.role === ROLES.DOCTOR) {
    const assignedPatientIds = await Appointment.distinct('patientId', {
      doctorId: actor.doctorId,
    });
    if (assignedPatientIds.length === 0) {
      return { items: [], meta: { page, limit, total: 0, totalPages: 1 } };
    }
    filter._id = { $in: assignedPatientIds };
  }

  if (bloodGroup) {
    filter.bloodGroup = bloodGroup;
  }
  if (search) {
    const safe = escapeRegex(search);
    const matchingUsers = await User.find({
      role: ROLES.PATIENT,
      deletedAt: null,
      $or: [
        { fullName: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } },
      ],
    })
      .select('_id')
      .lean();
    const userIds = matchingUsers.map((u) => u._id);

    filter.$or = [
      { patientCode: { $regex: safe, $options: 'i' } },
      ...(userIds.length > 0 ? [{ userId: { $in: userIds } }] : []),
    ];
  }

  const skip = (page - 1) * limit;
  const [patients, total] = await Promise.all([
    Patient.find(filter)
      .populate('userId', 'fullName email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Patient.countDocuments(filter),
  ]);

  return {
    items: patients.map(formatPatient),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

async function getPatientById(patientId, actor) {
  const patient = await Patient.findOne({ _id: patientId, deletedAt: null }).populate(
    'userId',
    'fullName email phone'
  );
  if (!patient) {
    throw new AppError('Patient not found', 404, ERROR_CODES.NOT_FOUND);
  }

  if (actor.role === ROLES.PATIENT && String(patient._id) !== String(actor.patientId)) {
    throw new AppError('You can only view your own patient profile', 403, ERROR_CODES.FORBIDDEN);
  }

  if (actor.role === ROLES.DOCTOR) {
    const hasRelationship = await Appointment.exists({
      doctorId: actor.doctorId,
      patientId: patient._id,
    });
    if (!hasRelationship) {
      throw new AppError(
        'You can only view patients assigned to your appointments',
        403,
        ERROR_CODES.FORBIDDEN
      );
    }
  }

  return formatPatient(patient);
}

async function updatePatientByAdmin(patientId, updates, actor, meta = {}) {
  const patient = await Patient.findOne({ _id: patientId, deletedAt: null });
  if (!patient) {
    throw new AppError('Patient not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await applyPatientUpdates(patient, updates);

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'PATIENT_UPDATED_BY_ADMIN',
    resourceType: 'Patient',
    resourceId: patient._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { updatedFields: Object.keys(updates) },
  });

  const refreshed = await Patient.findById(patient._id).populate('userId', 'fullName email phone');
  return formatPatient(refreshed);
}

async function deletePatient(patientId, actor, meta = {}) {
  const patient = await Patient.findOne({ _id: patientId, deletedAt: null });
  if (!patient) {
    throw new AppError('Patient not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      patient.isActive = false;
      patient.deletedAt = new Date();
      await patient.save({ session });

      await User.findByIdAndUpdate(
        patient.userId,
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
    action: 'PATIENT_DELETED',
    resourceType: 'Patient',
    resourceId: patient._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });
}

module.exports = {
  getMyPatientProfile,
  updateMyPatientProfile,
  listPatients,
  getPatientById,
  updatePatientByAdmin,
  deletePatient,
};
