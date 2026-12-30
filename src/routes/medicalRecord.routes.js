'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { uploadSingleDocument } = require('../middleware/upload.middleware');
const { ROLES } = require('../config/constants');
const medicalRecordController = require('../controllers/medicalRecord.controller');
const {
  createMedicalRecordSchema,
  updateMedicalRecordSchema,
  recordIdParamSchema,
  patientIdParamSchema,
  documentParamSchema,
} = require('../validators/medicalRecord.validator');

const router = express.Router();

router.use(authenticate);

// Create medical record (Doctor assigned to appointment OR Admin)
router.post(
  '/',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(createMedicalRecordSchema),
  medicalRecordController.createMedicalRecord
);

// List patient medical history & streamed CSV export (must precede /:id)
router.get(
  '/patient/:patientId/export',
  validate(patientIdParamSchema),
  medicalRecordController.exportPatientHistoryCsv
);
router.get(
  '/patient/:patientId',
  validate(patientIdParamSchema),
  medicalRecordController.listPatientMedicalRecords
);

// Single medical record read / update
router.get(
  '/:id',
  validate(recordIdParamSchema),
  medicalRecordController.getMedicalRecordById
);
router.patch(
  '/:id',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(updateMedicalRecordSchema),
  medicalRecordController.updateMedicalRecord
);

// Medical document upload (Multer + Buffer magic bytes), streamed download, delete
router.post(
  '/:id/documents',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(recordIdParamSchema),
  uploadSingleDocument,
  medicalRecordController.uploadDocument
);
router.get(
  '/:id/documents/:docId/download',
  validate(documentParamSchema),
  medicalRecordController.downloadDocument
);
router.delete(
  '/:id/documents/:docId',
  authorizeRoles(ROLES.DOCTOR, ROLES.ADMIN),
  validate(documentParamSchema),
  medicalRecordController.deleteDocument
);

module.exports = router;
