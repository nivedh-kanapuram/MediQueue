'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const doctorService = require('../services/doctor.service');

const metaOf = (req) => ({ requestId: req.requestId, ipAddress: req.ip });

const createDoctor = asyncHandler(async (req, res) => {
  const doctor = await doctorService.createDoctor(req.validated.body, req.user, metaOf(req));
  return sendSuccess(res, { statusCode: 201, message: 'Doctor profile created', data: doctor });
});

const listDoctors = asyncHandler(async (req, res) => {
  const { items, meta } = await doctorService.listDoctors(req.validated.query);
  return sendSuccess(res, { statusCode: 200, message: 'Doctors retrieved', data: items, meta });
});

const getDoctorById = asyncHandler(async (req, res) => {
  const doctor = await doctorService.getDoctorById(req.validated.params.id);
  return sendSuccess(res, { statusCode: 200, message: 'Doctor retrieved', data: doctor });
});

const getDoctorAvailability = asyncHandler(async (req, res) => {
  const availability = await doctorService.getDoctorAvailability(
    req.validated.params.id,
    req.validated.query.date
  );
  return sendSuccess(res, { statusCode: 200, message: 'Doctor availability retrieved', data: availability });
});

const updateDoctor = asyncHandler(async (req, res) => {
  const doctor = await doctorService.updateDoctor(
    req.validated.params.id,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, { statusCode: 200, message: 'Doctor profile updated', data: doctor });
});

const updateSchedule = asyncHandler(async (req, res) => {
  const doctor = await doctorService.updateDoctorSchedule(
    req.validated.params.id,
    req.validated.body.weeklySchedule,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, { statusCode: 200, message: 'Doctor schedule updated', data: doctor });
});

const addBlockedDate = asyncHandler(async (req, res) => {
  const result = await doctorService.addBlockedDate(
    req.validated.params.id,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, { statusCode: 201, message: 'Blocked date added', data: result });
});

const removeBlockedDate = asyncHandler(async (req, res) => {
  const doctor = await doctorService.removeBlockedDate(
    req.validated.params.id,
    req.validated.params.date,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, { statusCode: 200, message: 'Blocked date removed', data: doctor });
});

const deleteDoctor = asyncHandler(async (req, res) => {
  await doctorService.deleteDoctor(req.validated.params.id, req.user, metaOf(req));
  return res.status(204).send();
});

module.exports = {
  createDoctor,
  listDoctors,
  getDoctorById,
  getDoctorAvailability,
  updateDoctor,
  updateSchedule,
  addBlockedDate,
  removeBlockedDate,
  deleteDoctor,
};
