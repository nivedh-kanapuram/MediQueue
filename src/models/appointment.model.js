'use strict';

const mongoose = require('mongoose');
const {
  APPOINTMENT_STATUS,
  ACTIVE_APPOINTMENT_STATUSES,
  DEFAULT_TIMEZONE,
} = require('../config/constants');

const rescheduleHistorySchema = new mongoose.Schema(
  {
    fromQueueDate: { type: String, required: true },
    fromStartAt: { type: Date, required: true },
    fromEndAt: { type: Date, required: true },
    fromDoctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
    previousQueueId: { type: mongoose.Schema.Types.ObjectId, ref: 'Queue', required: true },
    previousTokenCode: { type: String, required: true },
    toQueueDate: { type: String, required: true },
    toStartAt: { type: Date, required: true },
    toEndAt: { type: Date, required: true },
    toDoctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
    newQueueId: { type: mongoose.Schema.Types.ObjectId, ref: 'Queue', required: true },
    newTokenCode: { type: String, required: true },
    reason: { type: String, trim: true, maxlength: 300, default: '' },
    rescheduledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rescheduledAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
    appointmentId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
    },
    queueDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    timezone: {
      type: String,
      required: true,
      default: DEFAULT_TIMEZONE,
    },
    startAt: {
      type: Date,
      required: true,
    },
    endAt: {
      type: Date,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 400,
      default: '',
    },
    status: {
      type: String,
      enum: Object.values(APPOINTMENT_STATUS),
      default: APPOINTMENT_STATUS.SCHEDULED,
      required: true,
    },
    currentQueueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Queue',
      default: null,
    },
    rescheduleCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    rescheduleHistory: {
      type: [rescheduleHistorySchema],
      default: [],
    },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancellationReason: { type: String, trim: true, maxlength: 300, default: '' },
  },
  {
    timestamps: true,
    collection: 'appointments',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Prevent exact duplicate active slot for the same doctor
appointmentSchema.index(
  { doctorId: 1, startAt: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_APPOINTMENT_STATUSES } },
    name: 'uniq_active_doctor_slot',
  }
);

// Prevent exact duplicate active slot for the same patient across all doctors
appointmentSchema.index(
  { patientId: 1, startAt: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_APPOINTMENT_STATUSES } },
    name: 'uniq_active_patient_slot',
  }
);

// Fast interval-overlap & daily listing indexes
appointmentSchema.index({ doctorId: 1, queueDate: 1, startAt: 1, endAt: 1 });
appointmentSchema.index({ patientId: 1, queueDate: 1, startAt: 1, endAt: 1 });
appointmentSchema.index({ status: 1, queueDate: 1 });

module.exports = mongoose.model('Appointment', appointmentSchema);
