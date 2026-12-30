'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const departmentService = require('../services/department.service');

const createDepartment = asyncHandler(async (req, res) => {
  const department = await departmentService.createDepartment(req.validated.body, req.user, {
    requestId: req.requestId,
    ipAddress: req.ip,
  });
  return sendSuccess(res, { statusCode: 201, message: 'Department created', data: department });
});

const listDepartments = asyncHandler(async (req, res) => {
  const { items, meta } = await departmentService.listDepartments(req.validated.query);
  return sendSuccess(res, { statusCode: 200, message: 'Departments retrieved', data: items, meta });
});

const getDepartmentById = asyncHandler(async (req, res) => {
  const department = await departmentService.getDepartmentById(req.validated.params.id);
  return sendSuccess(res, { statusCode: 200, message: 'Department retrieved', data: department });
});

const updateDepartment = asyncHandler(async (req, res) => {
  const department = await departmentService.updateDepartment(
    req.validated.params.id,
    req.validated.body,
    req.user,
    { requestId: req.requestId, ipAddress: req.ip }
  );
  return sendSuccess(res, { statusCode: 200, message: 'Department updated', data: department });
});

const deleteDepartment = asyncHandler(async (req, res) => {
  await departmentService.deleteDepartment(req.validated.params.id, req.user, {
    requestId: req.requestId,
    ipAddress: req.ip,
  });
  return res.status(204).send();
});

module.exports = {
  createDepartment,
  listDepartments,
  getDepartmentById,
  updateDepartment,
  deleteDepartment,
};
