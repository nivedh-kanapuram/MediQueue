'use strict';

const mongoose = require('mongoose');

const weeklySlotSchema = new mongoose.Schema(
  {
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 }, // 0=Sunday .. 6=Saturday
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    slotDurationMinutes: { type: Number, default: 15, min: 5, max: 120 },
  },
  { _id: false }
);

const blockedDateSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    reason: { type: String, trim: true, maxlength: 200, default: 'Unavailable' },
  },
  { _id: false }
);

const doctorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    doctorCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
    },
    specialization: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    qualifications: {
      type: [String],
      default: [],
    },
    experienceYears: {
      type: Number,
      default: 0,
      min: 0,
      max: 70,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    avgConsultationMinutes: {
      type: Number,
      default: 15,
      min: 5,
      max: 120,
    },
    maxDailyPatients: {
      type: Number,
      default: 25,
      min: 1,
      max: 200,
    },
    weeklySchedule: {
      type: [weeklySlotSchema],
      default: [],
    },
    blockedDates: {
      type: [blockedDateSchema],
      default: [],
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'doctors',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

doctorSchema.index({ departmentId: 1, isActive: 1, isAvailable: 1 });
doctorSchema.index({ specialization: 1, isActive: 1 });
doctorSchema.index({ consultationFee: 1 });

module.exports = mongoose.model('Doctor', doctorSchema);
