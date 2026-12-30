'use strict';

const AppError = require('../utils/AppError');
const { ERROR_CODES, ROLES } = require('../config/constants');
const { verifyAccessToken } = require('../utils/jwt');
const { User, Patient, Doctor } = require('../models');

/**
 * Verifies Bearer JWT, loads live User from MongoDB, checks account status
 * and tokenVersion (revocation after logout / password change / deactivation).
 */
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(
        new AppError('Authentication token required', 401, ERROR_CODES.UNAUTHORIZED)
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(
        new AppError('Authentication token required', 401, ERROR_CODES.UNAUTHORIZED)
      );
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (jwtErr) {
      const msg =
        jwtErr.name === 'TokenExpiredError'
          ? 'Authentication token has expired'
          : 'Invalid authentication token';
      return next(new AppError(msg, 401, ERROR_CODES.UNAUTHORIZED));
    }

    const user = await User.findById(payload.sub);
    if (!user || user.deletedAt || !user.isActive) {
      return next(
        new AppError('Account is inactive or no longer exists', 401, ERROR_CODES.UNAUTHORIZED)
      );
    }

    if ((user.tokenVersion || 0) !== (payload.tv || 0)) {
      return next(
        new AppError('Session has been revoked. Please log in again.', 401, ERROR_CODES.UNAUTHORIZED)
      );
    }

    req.user = {
      id: String(user._id),
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      patientId: null,
      doctorId: null,
    };

    // Attach linked role profile ID for fast ownership checks in downstream services
    if (user.role === ROLES.PATIENT) {
      const patient = await Patient.findOne({ userId: user._id }).select('_id').lean();
      if (patient) req.user.patientId = String(patient._id);
    } else if (user.role === ROLES.DOCTOR) {
      const doctor = await Doctor.findOne({ userId: user._id }).select('_id').lean();
      if (doctor) req.user.doctorId = String(doctor._id);
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Role-Based Access Control (RBAC) guard. Must run AFTER authenticate().
 */
function authorizeRoles(...allowedRoles) {
  return function checkRole(req, _res, next) {
    if (!req.user) {
      return next(
        new AppError('Authentication required', 401, ERROR_CODES.UNAUTHORIZED)
      );
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          'You do not have permission to perform this action',
          403,
          ERROR_CODES.FORBIDDEN
        )
      );
    }

    return next();
  };
}

/**
 * Ownership guard preventing IDOR: allows Admin OR the owning user only.
 */
function ensureSelfOrAdmin(getTargetUserId) {
  return function checkOwnership(req, _res, next) {
    if (!req.user) {
      return next(
        new AppError('Authentication required', 401, ERROR_CODES.UNAUTHORIZED)
      );
    }

    if (req.user.role === ROLES.ADMIN) {
      return next();
    }

    const targetId = String(getTargetUserId(req));
    if (req.user.id !== targetId) {
      return next(
        new AppError(
          'You can only access your own account record',
          403,
          ERROR_CODES.FORBIDDEN
        )
      );
    }

    return next();
  };
}

module.exports = {
  authenticate,
  authorizeRoles,
  ensureSelfOrAdmin,
};
