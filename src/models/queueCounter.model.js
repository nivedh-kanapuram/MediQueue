'use strict';

const mongoose = require('mongoose');

/**
 * Atomic per-doctor, per-date counter supporting safe concurrent booking:
 * - lastTokenNumber: strictly monotonic (NEVER decrements; prevents token reuse)
 * - capacityUsedCount: tracks slots consuming doctor.maxDailyPatients
 *   (increments on book/reschedule-in; decrements ONLY on cancel/reschedule-out)
 */
const queueCounterSchema = new mongoose.Schema(
  {
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    queueDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    lastTokenNumber: {
      type: Number,
      default: 0,
      min: 0,
    },
    capacityUsedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: 'queueCounters',
  }
);

queueCounterSchema.index(
  { doctorId: 1, queueDate: 1 },
  { unique: true, name: 'uniq_counter_doctor_date' }
);

module.exports = mongoose.model('QueueCounter', queueCounterSchema);
