'use strict';

/**
 * MediQueue application constants.
 * Centralizing enums, state transitions, and error codes prevents magic strings
 * from drifting across routes, validators, services, and database schemas.
 */

const ROLES = Object.freeze({
  ADMIN: 'admin',
  DOCTOR: 'doctor',
  PATIENT: 'patient',
});

const APPOINTMENT_STATUS = Object.freeze({
  SCHEDULED: 'scheduled',
  CONSULTING: 'consulting',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  MISSED: 'missed',
});

// Active statuses occupy a doctor/patient time slot for overlap checks
const ACTIVE_APPOINTMENT_STATUSES = Object.freeze([
  APPOINTMENT_STATUS.SCHEDULED,
  APPOINTMENT_STATUS.CONSULTING,
]);

const QUEUE_STATUS = Object.freeze({
  WAITING: 'waiting',
  CONSULTING: 'consulting',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  MISSED: 'missed',
});

// Active statuses mean a queue entry is the appointment's live queue record
const ACTIVE_QUEUE_STATUSES = Object.freeze([
  QUEUE_STATUS.WAITING,
  QUEUE_STATUS.CONSULTING,
]);

/**
 * Explicit Queue State Machine.
 * Prevents invalid status jumps (e.g., completed -> waiting).
 * Note: missed -> waiting is allowed for same-day late arrivals via re-queue.
 */
const ALLOWED_QUEUE_TRANSITIONS = Object.freeze({
  [QUEUE_STATUS.WAITING]: Object.freeze([
    QUEUE_STATUS.CONSULTING,
    QUEUE_STATUS.CANCELLED,
    QUEUE_STATUS.MISSED,
  ]),
  [QUEUE_STATUS.CONSULTING]: Object.freeze([
    QUEUE_STATUS.COMPLETED,
    QUEUE_STATUS.MISSED,
  ]),
  [QUEUE_STATUS.MISSED]: Object.freeze([
    QUEUE_STATUS.WAITING, // Late arrival re-queue (keeps same MQxxx token)
    QUEUE_STATUS.CANCELLED,
  ]),
  [QUEUE_STATUS.COMPLETED]: Object.freeze([]),
  [QUEUE_STATUS.CANCELLED]: Object.freeze([]),
});

const ERROR_CODES = Object.freeze({
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON: 'INVALID_JSON',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  CONFLICT: 'CONFLICT',
  DUPLICATE_SLOT: 'DUPLICATE_SLOT',
  DOCTOR_OVERLAP: 'DOCTOR_OVERLAP',
  PATIENT_OVERLAP: 'PATIENT_OVERLAP',
  DAILY_LIMIT_REACHED: 'DAILY_LIMIT_REACHED',
  INVALID_QUEUE_TRANSITION: 'INVALID_QUEUE_TRANSITION',
  DOCTOR_ALREADY_CONSULTING: 'DOCTOR_ALREADY_CONSULTING',
  UNSUPPORTED_FILE_TYPE: 'UNSUPPORTED_FILE_TYPE',
});

const DEFAULT_GRACE_PERIOD_MINUTES = 15;
const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const TOKEN_PREFIX = 'MQ';

// Standard two-session daily consultation hours (hospital local time)
const DEFAULT_CONSULTATION_SESSIONS = Object.freeze([
  Object.freeze({ name: 'morning', label: 'Morning Session', startTime: '09:00', endTime: '13:00' }),
  Object.freeze({ name: 'evening', label: 'Evening Session', startTime: '16:00', endTime: '22:30' }),
]);

module.exports = {
  ROLES,
  APPOINTMENT_STATUS,
  ACTIVE_APPOINTMENT_STATUSES,
  QUEUE_STATUS,
  ACTIVE_QUEUE_STATUSES,
  ALLOWED_QUEUE_TRANSITIONS,
  ERROR_CODES,
  DEFAULT_GRACE_PERIOD_MINUTES,
  DEFAULT_TIMEZONE,
  TOKEN_PREFIX,
  DEFAULT_CONSULTATION_SESSIONS,
};
