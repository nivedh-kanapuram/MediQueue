'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const patientService = require('../services/patient.service');

const metaOf = (req) => ({ requestId: req.requestId, ipAddress: req.ip });

const getMyProfile = asyncHandler(async (req, res) => {
  const patient = await patientService.getMyPatientProfile(req.user.id);
  return sendSuccess(res, { statusCode: 200, message: 'Patient profile retrieved', data: patient });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const patient = await patientService.updateMyPatientProfile(
    req.user.id,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, { statusCode: 200, message: 'Patient profile updated', data: patient });
});

const listPatients = asyncHandler(async (req, res) => {
  const { items, meta } = await patientService.listPatients(req.validated.query, req.user);
  return sendSuccess(res, { statusCode: 200, message: 'Patients retrieved', data: items, meta });
});

const getPatientById = asyncHandler(async (req, res) => {
  const patient = await patientService.getPatientById(req.validated.params.id, req.user);
  return sendSuccess(res, { statusCode: 200, message: 'Patient retrieved', data: patient });
});

const updatePatientByAdmin = asyncHandler(async (req, res) => {
  const patient = await patientService.updatePatientByAdmin(
    req.validated.params.id,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, { statusCode: 200, message: 'Patient updated', data: patient });
});

const deletePatient = asyncHandler(async (req, res) => {
  await patientService.deletePatient(req.validated.params.id, req.user, metaOf(req));
  return res.status(204).send();
});

module.exports = {
  getMyProfile,
  updateMyProfile,
  listPatients,
  getPatientById,
  updatePatientByAdmin,
  deletePatient,
};
