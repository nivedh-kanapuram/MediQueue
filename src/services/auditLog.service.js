'use strict';

const AppError = require('../utils/AppError');
const { ERROR_CODES } = require('../config/constants');
const { escapeRegex } = require('../utils/idGenerator');
const { AuditLog } = require('../models');

function formatAuditLog(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    actorUser:
      obj.actorUserId && typeof obj.actorUserId === 'object'
        ? {
            id: String(obj.actorUserId._id),
            fullName: obj.actorUserId.fullName,
            email: obj.actorUserId.email,
          }
        : obj.actorUserId
          ? String(obj.actorUserId)
          : null,
    actorRole: obj.actorRole,
    action: obj.action,
    resourceType: obj.resourceType,
    resourceId: obj.resourceId,
    requestId: obj.requestId,
    ipAddress: obj.ipAddress,
    metadata: obj.metadata || {},
    createdAt: obj.createdAt,
  };
}

async function listAuditLogs({
  action,
  resourceType,
  actorUserId,
  actorRole,
  search,
  dateFrom,
  dateTo,
  order = 'desc',
  page = 1,
  limit = 20,
}) {
  const filter = {};
  if (action) filter.action = { $regex: escapeRegex(action), $options: 'i' };
  if (resourceType) filter.resourceType = resourceType;
  if (actorUserId) filter.actorUserId = actorUserId;
  if (actorRole) filter.actorRole = actorRole;
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { action: { $regex: safe, $options: 'i' } },
      { resourceType: { $regex: safe, $options: 'i' } },
      { resourceId: { $regex: safe, $options: 'i' } },
    ];
  }
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
    if (dateTo) filter.createdAt.$lte = new Date(`${dateTo}T23:59:59.999Z`);
  }

  const skip = (page - 1) * limit;
  const sortDirection = order === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorUserId', 'fullName email')
      .sort({ createdAt: sortDirection })
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items: items.map(formatAuditLog),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

async function getAuditLogById(id) {
  const doc = await AuditLog.findById(id).populate('actorUserId', 'fullName email');
  if (!doc) {
    throw new AppError('Audit log entry not found', 404, ERROR_CODES.NOT_FOUND);
  }
  return formatAuditLog(doc);
}

module.exports = {
  listAuditLogs,
  getAuditLogById,
};
