'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const auditLogService = require('../services/auditLog.service');

const listAuditLogs = asyncHandler(async (req, res) => {
  const { items, meta } = await auditLogService.listAuditLogs(req.validated.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Audit logs retrieved',
    data: items,
    meta,
  });
});

const getAuditLogById = asyncHandler(async (req, res) => {
  const log = await auditLogService.getAuditLogById(req.validated.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Audit log entry retrieved',
    data: log,
  });
});

module.exports = {
  listAuditLogs,
  getAuditLogById,
};
