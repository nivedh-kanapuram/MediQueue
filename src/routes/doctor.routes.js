'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const doctorController = require('../controllers/doctor.controller');
const {
  createDoctorSchema,
  updateDoctorSchema,
  doctorIdParamSchema,
  listDoctorsQuerySchema,
  doctorAvailabilityQuerySchema,
  updateScheduleSchema,
  addBlockedDateSchema,
  removeBlockedDateSchema,
} = require('../validators/doctor.validator');

const router = express.Router();

// Public doctor directory & slot availability
router.get('/', validate(listDoctorsQuerySchema), doctorController.listDoctors);
router.get('/:id/availability', validate(doctorAvailabilityQuerySchema), doctorController.getDoctorAvailability);
router.get('/:id', validate(doctorIdParamSchema), doctorController.getDoctorById);

// Admin only: create & soft-delete doctor profiles
router.post(
  '/',
  authenticate,
  authorizeRoles(ROLES.ADMIN),
  validate(createDoctorSchema),
  doctorController.createDoctor
);
router.delete(
  '/:id',
  authenticate,
  authorizeRoles(ROLES.ADMIN),
  validate(doctorIdParamSchema),
  doctorController.deleteDoctor
);

// Admin OR owning doctor (enforced inside service layer)
router.patch(
  '/:id',
  authenticate,
  authorizeRoles(ROLES.ADMIN, ROLES.DOCTOR),
  validate(updateDoctorSchema),
  doctorController.updateDoctor
);
router.put(
  '/:id/schedule',
  authenticate,
  authorizeRoles(ROLES.ADMIN, ROLES.DOCTOR),
  validate(updateScheduleSchema),
  doctorController.updateSchedule
);
router.post(
  '/:id/blocked-dates',
  authenticate,
  authorizeRoles(ROLES.ADMIN, ROLES.DOCTOR),
  validate(addBlockedDateSchema),
  doctorController.addBlockedDate
);
router.delete(
  '/:id/blocked-dates/:date',
  authenticate,
  authorizeRoles(ROLES.ADMIN, ROLES.DOCTOR),
  validate(removeBlockedDateSchema),
  doctorController.removeBlockedDate
);

module.exports = router;
