'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const appointmentController = require('../controllers/appointment.controller');
const {
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  appointmentIdParamSchema,
  rescheduleAppointmentSchema,
  cancelAppointmentSchema,
} = require('../validators/appointment.validator');

const router = express.Router();

router.use(authenticate);

// Book appointment (Patient for self, Admin on behalf of a patient)
router.post(
  '/',
  authorizeRoles(ROLES.PATIENT, ROLES.ADMIN),
  validate(createAppointmentSchema),
  appointmentController.bookAppointment
);

// List appointments (role-scoped inside service)
router.get(
  '/',
  validate(listAppointmentsQuerySchema),
  appointmentController.listAppointments
);

// View single appointment with queue history (ownership/assignment scoped)
router.get(
  '/:id',
  validate(appointmentIdParamSchema),
  appointmentController.getAppointmentById
);

// Reschedule (keeps same appointmentId, cancels old token, issues new token)
router.patch(
  '/:id/reschedule',
  authorizeRoles(ROLES.PATIENT, ROLES.ADMIN),
  validate(rescheduleAppointmentSchema),
  appointmentController.rescheduleAppointment
);

// Cancel appointment (releases capacity, retires token permanently)
router.patch(
  '/:id/cancel',
  validate(cancelAppointmentSchema),
  appointmentController.cancelAppointment
);

module.exports = router;
