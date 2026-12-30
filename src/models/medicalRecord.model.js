'use strict';

const mongoose = require('mongoose');

const prescriptionItemSchema = new mongoose.Schema(
  {
    medicineName: { type: String, required: true, trim: true, maxlength: 120 },
    dosage: { type: String, required: true, trim: true, maxlength: 60 },
    frequency: { type: String, required: true, trim: true, maxlength: 60 },
    durationDays: { type: Number, required: true, min: 1, max: 365 },
    instructions: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    docId: { type: String, required: true },
    originalName: { type: String, required: true, trim: true },
    storedName: { type: String, required: true, trim: true }, // UUID filename on disk
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const medicalRecordSchema = new mongoose.Schema(
  {
    recordCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
      unique: true,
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
    diagnosis: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    symptoms: {
      type: [String],
      default: [],
    },
    vitals: {
      bloodPressure: { type: String, trim: true, default: '' },
      temperatureC: { type: Number, default: null },
      heartRateBpm: { type: Number, default: null },
      weightKg: { type: Number, default: null },
    },
    prescriptions: {
      type: [prescriptionItemSchema],
      default: [],
    },
    followUpDate: {
      type: String,
      match: /^\d{4}-\d{2}-\d{2}$/,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    documents: {
      type: [documentSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'medicalRecords',
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

medicalRecordSchema.index({ patientId: 1, createdAt: -1 });
medicalRecordSchema.index({ doctorId: 1, createdAt: -1 });

module.exports = mongoose.model('MedicalRecord', medicalRecordSchema);
