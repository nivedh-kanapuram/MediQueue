'use strict';

const mongoose = require('mongoose');
const { QUEUE_STATUS, ACTIVE_QUEUE_STATUSES } = require('../config/constants');

const queueSchema = new mongoose.Schema(
  {
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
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
    tokenNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    tokenCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    // Copied from appointment.startAt for fast indexed queue ordering without $lookup
    startAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(QUEUE_STATUS),
      default: QUEUE_STATUS.WAITING,
      required: true,
    },
    isRequeued: {
      type: Boolean,
      default: false,
    },
    requeuedAt: { type: Date, default: null },
    calledAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    missedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    notes: { type: String, trim: true, maxlength: 300, default: '' },
  },
  {
    timestamps: true,
    collection: 'queues',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Token number is unique and immutable within (doctorId, queueDate)
queueSchema.index(
  { doctorId: 1, queueDate: 1, tokenNumber: 1 },
  { unique: true, name: 'uniq_doctor_date_token' }
);

// An appointment may have historical cancelled/rescheduled rows, but AT MOST ONE active queue entry
queueSchema.index(
  { appointmentId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ACTIVE_QUEUE_STATUSES } },
    name: 'uniq_active_queue_per_appointment',
  }
);

// A doctor may have AT MOST ONE patient in 'consulting' status on a given day
queueSchema.index(
  { doctorId: 1, queueDate: 1 },
  {
    unique: true,
    partialFilterExpression: { status: QUEUE_STATUS.CONSULTING },
    name: 'uniq_consulting_per_doctor_date',
  }
);

// Primary turn-order index: (isRequeued ASC, startAt ASC, tokenNumber ASC)
queueSchema.index({
  doctorId: 1,
  queueDate: 1,
  status: 1,
  isRequeued: 1,
  startAt: 1,
  tokenNumber: 1,
});

module.exports = mongoose.model('Queue', queueSchema);
