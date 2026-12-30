'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const patientController = require('../controllers/patient.controller');
const {
  updateMyPatientSchema,
  updatePatientByAdminSchema,
  patientIdParamSchema,
  listPatientsQuerySchema,
} = require('../validators/patient.validator');

const router = express.Router();

router.use(authenticate);

// Patient self-service routes (MUST be defined before /:id)
router.get('/me', authorizeRoles(ROLES.PATIENT), patientController.getMyProfile);
router.patch(
  '/me',
  authorizeRoles(ROLES.PATIENT),
  validate(updateMyPatientSchema),
  patientController.updateMyProfile
);

// Admin (all) / Doctor (assigned patients only, enforced in service)
router.get(
  '/',
  authorizeRoles(ROLES.ADMIN, ROLES.DOCTOR),
  validate(listPatientsQuerySchema),
  patientController.listPatients
);

// Ownership / assignment check enforced inside service layer
router.get(
  '/:id',
  authorizeRoles(ROLES.ADMIN, ROLES.DOCTOR, ROLES.PATIENT),
  validate(patientIdParamSchema),
  patientController.getPatientById
);

// Admin only updates & soft deletes
router.patch(
  '/:id',
  authorizeRoles(ROLES.ADMIN),
  validate(updatePatientByAdminSchema),
  patientController.updatePatientByAdmin
);
router.delete(
  '/:id',
  authorizeRoles(ROLES.ADMIN),
  validate(patientIdParamSchema),
  patientController.deletePatient
);

module.exports = router;
