'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const appointmentService = require('../services/appointment.service');

const metaOf = (req) => ({ requestId: req.requestId, ipAddress: req.ip });

const bookAppointment = asyncHandler(async (req, res) => {
  const appointment = await appointmentService.bookAppointment(
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Appointment booked and queue token issued',
    data: appointment,
  });
});

const listAppointments = asyncHandler(async (req, res) => {
  const { items, meta } = await appointmentService.listAppointments(req.validated.query, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Appointments retrieved',
    data: items,
    meta,
  });
});

const getAppointmentById = asyncHandler(async (req, res) => {
  const appointment = await appointmentService.getAppointmentById(req.validated.params.id, req.user);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Appointment retrieved',
    data: appointment,
  });
});

const rescheduleAppointment = asyncHandler(async (req, res) => {
  const appointment = await appointmentService.rescheduleAppointment(
    req.validated.params.id,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Appointment rescheduled; previous token cancelled and new token issued',
    data: appointment,
  });
});

const cancelAppointment = asyncHandler(async (req, res) => {
  const appointment = await appointmentService.cancelAppointment(
    req.validated.params.id,
    req.validated.body || {},
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Appointment cancelled',
    data: appointment,
  });
});

module.exports = {
  bookAppointment,
  listAppointments,
  getAppointmentById,
  rescheduleAppointment,
  cancelAppointment,
};
