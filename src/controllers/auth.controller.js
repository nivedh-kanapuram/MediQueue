'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const authService = require('../services/auth.service');

function getMeta(req) {
  return {
    requestId: req.requestId,
    ipAddress: req.ip,
  };
}

const register = asyncHandler(async (req, res) => {
  const result = await authService.registerPatient(req.validated.body, getMeta(req));
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Patient account registered successfully',
    data: result,
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.validated.body, getMeta(req));
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Login successful',
    data: result,
  });
});

const logout = asyncHandler(async (req, res) => {
  await authService.logoutUser(req.user.id, req.user.role, getMeta(req));
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Logged out successfully. Previous tokens have been revoked.',
    data: null,
  });
});

const me = asyncHandler(async (req, res) => {
  const profile = await authService.getProfile(req.user.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Authenticated user profile retrieved',
    data: profile,
  });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user.id, req.validated.body, getMeta(req));
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Password changed successfully. Please log in again.',
    data: null,
  });
});

const listUsers = asyncHandler(async (req, res) => {
  const { items, meta } = await authService.listUsers(req.validated.query);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Users retrieved',
    data: items,
    meta,
  });
});

const getUserById = asyncHandler(async (req, res) => {
  const user = await authService.getUserById(req.validated.params.id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'User retrieved',
    data: user,
  });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const user = await authService.updateUserStatus(
    req.user.id,
    req.validated.params.id,
    req.validated.body.isActive,
    getMeta(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'User account status updated',
    data: user,
  });
});

const updateUserRole = asyncHandler(async (req, res) => {
  const user = await authService.updateUserRole(
    req.user.id,
    req.validated.params.id,
    req.validated.body.role,
    getMeta(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'User role updated',
    data: user,
  });
});

module.exports = {
  register,
  login,
  logout,
  me,
  changePassword,
  listUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
};
