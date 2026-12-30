'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const medicalRecordService = require('../services/medicalRecord.service');

const metaOf = (req) => ({ requestId: req.requestId, ipAddress: req.ip });

const createMedicalRecord = asyncHandler(async (req, res) => {
  const record = await medicalRecordService.createMedicalRecord(
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Medical record created',
    data: record,
  });
});

const getMedicalRecordById = asyncHandler(async (req, res) => {
  const record = await medicalRecordService.getMedicalRecordById(
    req.validated.params.id,
    req.user
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Medical record retrieved',
    data: record,
  });
});

const listPatientMedicalRecords = asyncHandler(async (req, res) => {
  const { items, meta } = await medicalRecordService.listPatientMedicalRecords(
    req.validated.params.patientId,
    req.validated.query,
    req.user
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Patient medical records retrieved',
    data: items,
    meta,
  });
});

const updateMedicalRecord = asyncHandler(async (req, res) => {
  const record = await medicalRecordService.updateMedicalRecord(
    req.validated.params.id,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Medical record updated',
    data: record,
  });
});

const uploadDocument = asyncHandler(async (req, res) => {
  const doc = await medicalRecordService.uploadDocument(
    req.validated.params.id,
    req.file,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Medical document uploaded successfully',
    data: doc,
  });
});

const downloadDocument = asyncHandler(async (req, res) => {
  await medicalRecordService.downloadDocument(
    req.validated.params.id,
    req.validated.params.docId,
    req.user,
    res
  );
});

const deleteDocument = asyncHandler(async (req, res) => {
  await medicalRecordService.deleteDocument(
    req.validated.params.id,
    req.validated.params.docId,
    req.user,
    metaOf(req)
  );
  return res.status(204).send();
});

const exportPatientHistoryCsv = asyncHandler(async (req, res) => {
  await medicalRecordService.exportPatientHistoryCsv(
    req.validated.params.patientId,
    req.user,
    res
  );
});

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
