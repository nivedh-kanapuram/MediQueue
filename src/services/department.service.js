'use strict';

const AppError = require('../utils/AppError');
const { ERROR_CODES } = require('../config/constants');
const { escapeRegex } = require('../utils/idGenerator');
const { writeAuditLog } = require('../utils/audit');
const { Department, Doctor } = require('../models');

async function createDepartment(data, actor, meta = {}) {
  const existing = await Department.findOne({ code: data.code }).lean();
  if (existing) {
    throw new AppError(
      `Department with code "${data.code}" already exists`,
      409,
      ERROR_CODES.CONFLICT
    );
  }

  const department = await Department.create(data);

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DEPARTMENT_CREATED',
    resourceType: 'Department',
    resourceId: department._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { code: department.code },
  });

  return department;
}

async function listDepartments({ activeOnly, search, sortBy = 'name', order = 'asc', page = 1, limit = 20 }) {
  const filter = { deletedAt: null };
  if (activeOnly === true) {
    filter.isActive = true;
  }
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { code: { $regex: safe, $options: 'i' } },
      { name: { $regex: safe, $options: 'i' } },
    ];
  }

  const skip = (page - 1) * limit;
  const sortDirection = order === 'desc' ? -1 : 1;

  const [items, total] = await Promise.all([
    Department.find(filter).sort({ [sortBy]: sortDirection }).skip(skip).limit(limit),
    Department.countDocuments(filter),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

async function getDepartmentById(id) {
  const department = await Department.findOne({ _id: id, deletedAt: null }).lean();
  if (!department) {
    throw new AppError('Department not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const activeDoctorCount = await Doctor.countDocuments({
    departmentId: department._id,
    isActive: true,
    deletedAt: null,
  });

  return { ...department, activeDoctorCount };
}

async function updateDepartment(id, updates, actor, meta = {}) {
  const department = await Department.findOneAndUpdate(
    { _id: id, deletedAt: null },
    updates,
    { returnDocument: 'after', runValidators: true }
  );
  if (!department) {
    throw new AppError('Department not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DEPARTMENT_UPDATED',
    resourceType: 'Department',
    resourceId: department._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { updatedFields: Object.keys(updates) },
  });

  return department;
}

async function deleteDepartment(id, actor, meta = {}) {
  const department = await Department.findOne({ _id: id, deletedAt: null });
  if (!department) {
    throw new AppError('Department not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const activeDoctors = await Doctor.countDocuments({
    departmentId: department._id,
    isActive: true,
    deletedAt: null,
  });
  if (activeDoctors > 0) {
    throw new AppError(
      `Cannot deactivate department while ${activeDoctors} active doctor(s) are assigned to it`,
      409,
      ERROR_CODES.CONFLICT
    );
  }

  department.isActive = false;
  department.deletedAt = new Date();
  await department.save();

  await writeAuditLog({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DEPARTMENT_DELETED',
    resourceType: 'Department',
    resourceId: department._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });
}

module.exports = {
  createDepartment,
  listDepartments,
  getDepartmentById,
  updateDepartment,
  deleteDepartment,
};
