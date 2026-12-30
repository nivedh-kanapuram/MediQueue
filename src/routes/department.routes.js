'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const departmentController = require('../controllers/department.controller');
const {
  createDepartmentSchema,
  updateDepartmentSchema,
  departmentIdParamSchema,
  listDepartmentsQuerySchema,
} = require('../validators/department.validator');

const router = express.Router();

// Public reads
router.get('/', validate(listDepartmentsQuerySchema), departmentController.listDepartments);
router.get('/:id', validate(departmentIdParamSchema), departmentController.getDepartmentById);

// Admin writes
router.post(
  '/',
  authenticate,
  authorizeRoles(ROLES.ADMIN),
  validate(createDepartmentSchema),
  departmentController.createDepartment
);
router.patch(
  '/:id',
  authenticate,
  authorizeRoles(ROLES.ADMIN),
  validate(updateDepartmentSchema),
  departmentController.updateDepartment
);
router.delete(
  '/:id',
  authenticate,
  authorizeRoles(ROLES.ADMIN),
  validate(departmentIdParamSchema),
  departmentController.deleteDepartment
);

module.exports = router;
