'use strict';

const express = require('express');
const validate = require('../middleware/validate.middleware');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const auditLogController = require('../controllers/auditLog.controller');
const {
  listAuditLogsQuerySchema,
  auditLogIdParamSchema,
} = require('../validators/auditLog.validator');

const router = express.Router();

// Strictly Admin only
router.use(authenticate, authorizeRoles(ROLES.ADMIN));

router.get('/', validate(listAuditLogsQuerySchema), auditLogController.listAuditLogs);
router.get('/:id', validate(auditLogIdParamSchema), auditLogController.getAuditLogById);

module.exports = router;
