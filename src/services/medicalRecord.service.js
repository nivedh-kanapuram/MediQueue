'use strict';

const crypto = require('crypto');
const AppError = require('../utils/AppError');
const { ROLES, ERROR_CODES, APPOINTMENT_STATUS } = require('../config/constants');
const { generateEntityCode } = require('../utils/idGenerator');
const { writeAuditLog } = require('../utils/audit');
const {
  sanitizeOriginalFilename,
  resolveSafeUploadPath,
  verifyFileMagicBytes,
  fileExists,
  safeDeleteFile,
} = require('../utils/fileHelper');
const { streamFileToResponse, streamRowsAsCsv } = require('../streams/csvTransform');
const { MedicalRecord, Appointment, Patient } = require('../models');

function formatRecord(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    recordCode: obj.recordCode,
    appointment:
      obj.appointmentId && typeof obj.appointmentId === 'object'
        ? {
            id: String(obj.appointmentId._id),
            appointmentId: obj.appointmentId.appointmentId,
            queueDate: obj.appointmentId.queueDate,
            status: obj.appointmentId.status,
          }
        : String(obj.appointmentId),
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
    diagnosis: obj.diagnosis,
    symptoms: obj.symptoms,
    vitals: obj.vitals,
    prescriptions: obj.prescriptions,
    followUpDate: obj.followUpDate,
    notes: obj.notes,
    documents: (obj.documents || []).map((d) => ({
      docId: d.docId,
      originalName: d.originalName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      uploadedBy: String(d.uploadedBy),
      uploadedAt: d.uploadedAt,
    })),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

function populateRecordQuery(query) {
  return query
    .populate('appointmentId', 'appointmentId queueDate status')
    .populate({
      path: 'patientId',
      select: 'patientCode userId',
      populate: { path: 'userId', select: 'fullName' },
    })
    .populate({
      path: 'doctorId',
      select: 'doctorCode specialization userId',
      populate: { path: 'userId', select: 'fullName' },
    });
}

function assertCanReadRecord(actor, record) {
  if (actor.role === ROLES.ADMIN) return;
  const recordPatientId = String(record.patientId._id || record.patientId);
  const recordDoctorId = String(record.doctorId._id || record.doctorId);

  if (actor.role === ROLES.PATIENT && recordPatientId === String(actor.patientId)) return;
  if (actor.role === ROLES.DOCTOR && recordDoctorId === String(actor.doctorId)) return;

  throw new AppError(
    'You do not have permission to access this medical record',
    403,
    ERROR_CODES.FORBIDDEN
  );
}

function assertCanModifyRecord(actor, record) {
  if (actor.role === ROLES.ADMIN) return;
  const recordDoctorId = String(record.doctorId._id || record.doctorId);
  if (actor.role === ROLES.DOCTOR && recordDoctorId === String(actor.doctorId)) return;

  throw new AppError(
    'Only the authoring doctor or an administrator can modify this medical record',
    403,
    ERROR_CODES.FORBIDDEN
  );
}

async function assertCanAccessPatientHistory(actor, patientId) {
  if (actor.role === ROLES.ADMIN) return;
  if (actor.role === ROLES.PATIENT) {
    if (String(actor.patientId) !== String(patientId)) {
      throw new AppError(
        'You can only access your own medical history',
        403,
        ERROR_CODES.FORBIDDEN
      );
    }
    return;
  }
  if (actor.role === ROLES.DOCTOR) {
    const hasAppt = await Appointment.exists({
      doctorId: actor.doctorId,
      patientId,
    });
    if (!hasAppt) {
      throw new AppError(
        'You can only view medical history for patients assigned to your appointments',
        403,
        ERROR_CODES.FORBIDDEN
      );
    }
    return;
  }
  throw new AppError('Forbidden', 403, ERROR_CODES.FORBIDDEN);
}

async function createMedicalRecord(payload, actor, meta = {}) {
  const appointment = await Appointment.findById(payload.appointmentId).lean();
  if (!appointment) {
    throw new AppError('Appointment not found', 404, ERROR_CODES.NOT_FOUND);
  }

  if (actor.role === ROLES.DOCTOR && String(appointment.doctorId) !== String(actor.doctorId)) {
    throw new AppError(
      'You can only create medical records for your own assigned appointments',
      403,
      ERROR_CODES.FORBIDDEN
    );
  }

  if (appointment.status === APPOINTMENT_STATUS.CANCELLED) {
    throw new AppError(
      'Cannot create a medical record for a cancelled appointment',
      409,
      ERROR_CODES.CONFLICT
    );
  }

  const existing = await MedicalRecord.findOne({ appointmentId: appointment._id }).lean();
  if (existing) {
    throw new AppError(
      'A medical record already exists for this appointment',
      409,
      ERROR_CODES.CONFLICT
    );
  }

  const created = await MedicalRecord.create({
    recordCode: generateEntityCode('MED'),
    appointmentId: appointment._id,
    patientId: appointment.patientId,
    doctorId: appointment.doctorId,
    diagnosis: payload.diagnosis,
    symptoms: payload.symptoms || [],
    vitals: payload.vitals || undefined,
    prescriptions: payload.prescriptions || [],
    followUpDate: payload.followUpDate || null,
    notes: payload.notes || '',
  });

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'MEDICAL_RECORD_CREATED',
    resourceType: 'MedicalRecord',
    resourceId: created._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { recordCode: created.recordCode, appointmentId: appointment.appointmentId },
  });

  const populated = await populateRecordQuery(MedicalRecord.findById(created._id));
  return formatRecord(populated);
}

async function getMedicalRecordById(id, actor) {
  const record = await populateRecordQuery(MedicalRecord.findById(id));
  if (!record) {
    throw new AppError('Medical record not found', 404, ERROR_CODES.NOT_FOUND);
  }
  assertCanReadRecord(actor, record);
  return formatRecord(record);
}

async function listPatientMedicalRecords(patientId, { page = 1, limit = 20 }, actor) {
  const patient = await Patient.findById(patientId).select('_id').lean();
  if (!patient) {
    throw new AppError('Patient not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await assertCanAccessPatientHistory(actor, patientId);

  const filter = { patientId };
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    populateRecordQuery(
      MedicalRecord.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
    ),
    MedicalRecord.countDocuments(filter),
  ]);

  return {
    items: items.map(formatRecord),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

async function updateMedicalRecord(id, updates, actor, meta = {}) {
  const record = await MedicalRecord.findById(id);
  if (!record) {
    throw new AppError('Medical record not found', 404, ERROR_CODES.NOT_FOUND);
  }
  assertCanModifyRecord(actor, record);

  Object.assign(record, updates);
  await record.save();

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'MEDICAL_RECORD_UPDATED',
    resourceType: 'MedicalRecord',
    resourceId: record._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { updatedFields: Object.keys(updates) },
  });

  const populated = await populateRecordQuery(MedicalRecord.findById(record._id));
  return formatRecord(populated);
}

/**
 * Attaches an uploaded document to a medical record.
 * Security guarantees:
 *  - Authorization checked before keeping file.
 *  - Buffer magic-byte signature checked (first 12 bytes only — memory safe).
 *  - Never stores binary file contents inside MongoDB.
 *  - Always cleans up disk file in `catch` so zero orphaned files remain on failure.
 */
async function uploadDocument(recordId, file, actor, meta = {}) {
  if (!file) {
    throw new AppError('No document file uploaded (field name must be "document")', 400, ERROR_CODES.VALIDATION_ERROR);
  }

  try {
    const record = await MedicalRecord.findById(recordId);
    if (!record) {
      throw new AppError('Medical record not found', 404, ERROR_CODES.NOT_FOUND);
    }
    assertCanModifyRecord(actor, record);

    const { valid, detected } = await verifyFileMagicBytes(file.path, file.mimetype);
    if (!valid) {
      throw new AppError(
        `Uploaded file content does not match declared type "${file.mimetype}" (detected: ${detected || 'unknown'})`,
        415,
        ERROR_CODES.UNSUPPORTED_FILE_TYPE
      );
    }

    const docMeta = {
      docId: crypto.randomUUID(),
      originalName: sanitizeOriginalFilename(file.originalname),
      storedName: file.filename,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      uploadedBy: actor.id,
      uploadedAt: new Date(),
    };

    record.documents.push(docMeta);
    await record.save();

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'MEDICAL_DOCUMENT_UPLOADED',
      resourceType: 'MedicalRecord',
      resourceId: record._id,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
      metadata: {
        docId: docMeta.docId,
        mimeType: docMeta.mimeType,
        sizeBytes: docMeta.sizeBytes,
      },
    });

    return {
      docId: docMeta.docId,
      originalName: docMeta.originalName,
      mimeType: docMeta.mimeType,
      sizeBytes: docMeta.sizeBytes,
      uploadedAt: docMeta.uploadedAt,
    };
  } catch (err) {
    // Prevent orphaned files when auth, magic-byte validation, or DB save fails
    await safeDeleteFile(file.path).catch(() => {});
    throw err;
  }
}

async function downloadDocument(recordId, docId, actor, res) {
  const record = await MedicalRecord.findById(recordId).lean();
  if (!record) {
    throw new AppError('Medical record not found', 404, ERROR_CODES.NOT_FOUND);
  }
  assertCanReadRecord(actor, record);

  const doc = (record.documents || []).find((d) => d.docId === docId);
  if (!doc) {
    throw new AppError('Document not found on this medical record', 404, ERROR_CODES.NOT_FOUND);
  }

  const safePath = resolveSafeUploadPath(doc.storedName);
  if (!safePath || !(await fileExists(safePath))) {
    throw new AppError('Document file is missing from storage', 404, ERROR_CODES.NOT_FOUND);
  }

  await streamFileToResponse(safePath, res, {
    mimeType: doc.mimeType,
    downloadName: doc.originalName,
  });
}

async function deleteDocument(recordId, docId, actor, meta = {}) {
  const record = await MedicalRecord.findById(recordId);
  if (!record) {
    throw new AppError('Medical record not found', 404, ERROR_CODES.NOT_FOUND);
  }
  assertCanModifyRecord(actor, record);

  const idx = record.documents.findIndex((d) => d.docId === docId);
  if (idx === -1) {
    throw new AppError('Document not found on this medical record', 404, ERROR_CODES.NOT_FOUND);
  }

  const [removed] = record.documents.splice(idx, 1);
  await record.save();

  const safePath = resolveSafeUploadPath(removed.storedName);
  if (safePath) {
    await safeDeleteFile(safePath);
  }

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'MEDICAL_DOCUMENT_DELETED',
    resourceType: 'MedicalRecord',
    resourceId: record._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { docId: removed.docId },
  });
}

/**
 * Streams a patient's medical record history as CSV using Mongoose cursor (async iterable)
 * piped through custom CsvTransformStream -> HTTP response (Module 7).
 */
async function exportPatientHistoryCsv(patientId, actor, res) {
  const patient = await Patient.findById(patientId).select('patientCode').lean();
  if (!patient) {
    throw new AppError('Patient not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await assertCanAccessPatientHistory(actor, patientId);

  const cursor = MedicalRecord.find({ patientId })
    .populate('appointmentId', 'appointmentId queueDate')
    .populate('doctorId', 'doctorCode specialization')
    .sort({ createdAt: -1 })
    .lean()
    .cursor();

  const columns = [
    { key: 'recordCode', label: 'Record Code' },
    { key: 'appointmentCode', label: 'Appointment ID', value: (r) => (r.appointmentId ? r.appointmentId.appointmentId : '') },
    { key: 'queueDate', label: 'Date', value: (r) => (r.appointmentId ? r.appointmentId.queueDate : '') },
    { key: 'doctorCode', label: 'Doctor Code', value: (r) => (r.doctorId ? r.doctorId.doctorCode : '') },
    { key: 'specialization', label: 'Specialization', value: (r) => (r.doctorId ? r.doctorId.specialization : '') },
    { key: 'diagnosis', label: 'Diagnosis' },
    { key: 'symptoms', label: 'Symptoms', value: (r) => (r.symptoms || []).join('; ') },
    { key: 'prescriptionCount', label: 'Prescriptions', value: (r) => (r.prescriptions || []).length },
    { key: 'documentCount', label: 'Documents', value: (r) => (r.documents || []).length },
    { key: 'followUpDate', label: 'Follow-Up Date' },
    { key: 'createdAt', label: 'Created At' },
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="medical-history-${patient.patientCode}.csv"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');

  await streamRowsAsCsv(cursor, columns, res);
}

module.exports = {
  createMedicalRecord,
  getMedicalRecordById,
  listPatientMedicalRecords,
  updateMedicalRecord,
  uploadDocument,
  downloadDocument,
  deleteDocument,
  exportPatientHistoryCsv,
};
