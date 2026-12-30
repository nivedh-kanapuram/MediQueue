'use strict';

const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { ROLES, ERROR_CODES } = require('../config/constants');
const { env } = require('../config/env');
const { signAccessToken } = require('../utils/jwt');
const { generateEntityCode, escapeRegex } = require('../utils/idGenerator');
const { User, Patient, Doctor, AuditLog } = require('../models');

function toSafeUser(user) {
  return {
    id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function writeAudit({ actorUserId, actorRole, action, resourceType, resourceId, requestId, ipAddress, metadata = {} }) {
  try {
    await AuditLog.create({
      actorUserId: actorUserId || null,
      actorRole: actorRole || 'anonymous',
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      requestId: requestId || null,
      ipAddress: ipAddress || null,
      metadata,
    });
  } catch {
    // Audit log write failure should never crash auth responses
  }
}

/**
 * Public patient self-registration (atomic transaction creates User + Patient profile).
 */
async function registerPatient({ fullName, email, phone, password }, meta = {}) {
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new AppError('An account with this email already exists', 409, ERROR_CODES.CONFLICT);
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);
  const session = await mongoose.startSession();
  let createdUser;
  let createdPatient;

  try {
    await session.withTransaction(async () => {
      const [user] = await User.create(
        [
          {
            fullName,
            email,
            phone: phone || null,
            passwordHash,
            role: ROLES.PATIENT, // Always forced server-side
            isActive: true,
          },
        ],
        { session }
      );

      const [patient] = await Patient.create(
        [
          {
            userId: user._id,
            patientCode: generateEntityCode('PAT'),
          },
        ],
        { session }
      );

      createdUser = user;
      createdPatient = patient;
    });
  } finally {
    await session.endSession();
  }

  const accessToken = signAccessToken(createdUser);

  await writeAudit({
    actorUserId: createdUser._id,
    actorRole: createdUser.role,
    action: 'AUTH_REGISTER',
    resourceType: 'User',
    resourceId: createdUser._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });

  return {
    user: toSafeUser(createdUser),
    patient: {
      id: String(createdPatient._id),
      patientCode: createdPatient.patientCode,
    },
    accessToken,
  };
}

async function loginUser({ email, password }, meta = {}) {
  const user = await User.findOne({ email }).select('+passwordHash');
  // Generic error message prevents user-enumeration attacks
  if (!user || user.deletedAt) {
    throw new AppError('Invalid email or password', 401, ERROR_CODES.UNAUTHORIZED);
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401, ERROR_CODES.UNAUTHORIZED);
  }

  if (!user.isActive) {
    throw new AppError(
      'Your account has been deactivated. Contact the hospital administrator.',
      403,
      ERROR_CODES.FORBIDDEN
    );
  }

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = signAccessToken(user);

  await writeAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: 'AUTH_LOGIN',
    resourceType: 'User',
    resourceId: user._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });

  return {
    user: toSafeUser(user),
    accessToken,
  };
}

async function logoutUser(userId, actorRole, meta = {}) {
  await User.findByIdAndUpdate(userId, { $inc: { tokenVersion: 1 } });
  await writeAudit({
    actorUserId: userId,
    actorRole,
    action: 'AUTH_LOGOUT',
    resourceType: 'User',
    resourceId: userId,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });
}

async function getProfile(userId) {
  const user = await User.findById(userId);
  if (!user || user.deletedAt) {
    throw new AppError('User not found', 404, ERROR_CODES.NOT_FOUND);
  }

  let profile = null;
  if (user.role === ROLES.PATIENT) {
    profile = await Patient.findOne({ userId: user._id }).lean();
  } else if (user.role === ROLES.DOCTOR) {
    profile = await Doctor.findOne({ userId: user._id })
      .populate('departmentId', 'code name')
      .lean();
  }

  return {
    user: toSafeUser(user),
    profile,
  };
}

async function changePassword(userId, { currentPassword, newPassword }, meta = {}) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || user.deletedAt) {
    throw new AppError('User not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Current password is incorrect', 401, ERROR_CODES.UNAUTHORIZED);
  }

  if (currentPassword === newPassword) {
    throw new AppError(
      'New password must be different from current password',
      422,
      ERROR_CODES.VALIDATION_ERROR
    );
  }

  user.passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);
  user.tokenVersion = (user.tokenVersion || 0) + 1; // Revokes all existing JWTs
  await user.save();

  await writeAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: 'AUTH_PASSWORD_CHANGED',
    resourceType: 'User',
    resourceId: user._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });
}

// --- Admin User Management ---

async function listUsers({ role, isActive, search, sortBy = 'createdAt', order = 'desc', page = 1, limit = 10 }) {
  const filter = { deletedAt: null };
  if (role) filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive;
  if (search) {
    const safe = escapeRegex(search);
    filter.$or = [
      { fullName: { $regex: safe, $options: 'i' } },
      { email: { $regex: safe, $options: 'i' } },
    ];
  }

  const sortDirection = order === 'asc' ? 1 : -1;
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(filter).sort({ [sortBy]: sortDirection }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    items: users.map(toSafeUser),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getUserById(userId) {
  const user = await User.findOne({ _id: userId, deletedAt: null });
  if (!user) {
    throw new AppError('User not found', 404, ERROR_CODES.NOT_FOUND);
  }
  return toSafeUser(user);
}

async function updateUserStatus(adminId, targetUserId, isActive, meta = {}) {
  if (String(adminId) === String(targetUserId) && !isActive) {
    throw new AppError(
      'Administrators cannot deactivate their own account',
      400,
      ERROR_CODES.CONFLICT
    );
  }

  const update = { isActive };
  if (!isActive) {
    update.$inc = { tokenVersion: 1 }; // Immediately revoke active sessions
  }

  const user = await User.findOneAndUpdate(
    { _id: targetUserId, deletedAt: null },
    update,
    { returnDocument: 'after' }
  );

  if (!user) {
    throw new AppError('User not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await writeAudit({
    actorUserId: adminId,
    actorRole: ROLES.ADMIN,
    action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    resourceType: 'User',
    resourceId: user._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
  });

  return toSafeUser(user);
}

async function updateUserRole(adminId, targetUserId, role, meta = {}) {
  if (String(adminId) === String(targetUserId) && role !== ROLES.ADMIN) {
    throw new AppError(
      'Administrators cannot remove their own admin role',
      400,
      ERROR_CODES.CONFLICT
    );
  }

  const user = await User.findOneAndUpdate(
    { _id: targetUserId, deletedAt: null },
    { role, $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' }
  );

  if (!user) {
    throw new AppError('User not found', 404, ERROR_CODES.NOT_FOUND);
  }

  await writeAudit({
    actorUserId: adminId,
    actorRole: ROLES.ADMIN,
    action: 'USER_ROLE_UPDATED',
    resourceType: 'User',
    resourceId: user._id,
    requestId: meta.requestId,
    ipAddress: meta.ipAddress,
    metadata: { newRole: role },
  });

  return toSafeUser(user);
}

module.exports = {
  toSafeUser,
  registerPatient,
  loginUser,
  logoutUser,
  getProfile,
  changePassword,
  listUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
};
