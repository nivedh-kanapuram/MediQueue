'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const {
  authenticate,
  authorizeRoles,
  ensureSelfOrAdmin,
} = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const authController = require('../controllers/auth.controller');
const {
  userIdParamSchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  updateUserRoleSchema,
} = require('../validators/auth.validator');

const router = express.Router();

// All user management routes require authentication
router.use(authenticate);

// Admin only: list users, change status, change role
router.get(
  '/',
  authorizeRoles(ROLES.ADMIN),
  validate(listUsersQuerySchema),
  authController.listUsers
);
router.patch(
  '/:id/status',
  authorizeRoles(ROLES.ADMIN),
  validate(updateUserStatusSchema),
  authController.updateUserStatus
);
router.patch(
  '/:id/role',
  authorizeRoles(ROLES.ADMIN),
  validate(updateUserRoleSchema),
  authController.updateUserRole
);

// Ownership check (IDOR prevention): self OR Admin only
router.get(
  '/:id',
  validate(userIdParamSchema),
  ensureSelfOrAdmin((req) => req.validated.params.id),
  authController.getUserById
);

module.exports = router;
