'use strict';

const User = require('./user.model');
const Department = require('./department.model');
const Patient = require('./patient.model');
const Doctor = require('./doctor.model');
const Appointment = require('./appointment.model');
const Queue = require('./queue.model');
const QueueCounter = require('./queueCounter.model');
const MedicalRecord = require('./medicalRecord.model');
const Notification = require('./notification.model');
const AuditLog = require('./auditLog.model');

module.exports = {
  User,
  Department,
  Patient,
  Doctor,
  Appointment,
  Queue,
  QueueCounter,
  MedicalRecord,
  Notification,
  AuditLog,
};
