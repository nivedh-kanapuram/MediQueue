'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');

const prescriptionItemSchema = z
  .object({
    medicineName: z.string().trim().min(1).max(120),
    dosage: z.string().trim().min(1).max(60),
    frequency: z.string().trim().min(1).max(60),
    durationDays: z.number().int().min(1).max(365),
    instructions: z.string().trim().max(200).optional().default(''),
  })
  .strict();

const vitalsSchema = z
  .object({
    bloodPressure: z.string().trim().max(30).optional().default(''),
    temperatureC: z.number().min(25).max(46).nullable().optional().default(null),
    heartRateBpm: z.number().int().min(20).max(260).nullable().optional().default(null),
    weightKg: z.number().min(0.5).max(400).nullable().optional().default(null),
  })
  .strict();

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'followUpDate must use YYYY-MM-DD format');

const createMedicalRecordSchema = {
  body: z
    .object({
      appointmentId: objectIdSchema,
      diagnosis: z.string().trim().min(2).max(1000),
      symptoms: z.array(z.string().trim().min(1).max(100)).max(30).optional().default([]),
      vitals: vitalsSchema.optional(),
      prescriptions: z.array(prescriptionItemSchema).max(30).optional().default([]),
      followUpDate: dateSchema.nullable().optional().default(null),
      notes: z.string().trim().max(2000).optional().default(''),
    })
    .strict(),
};

const updateMedicalRecordSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      diagnosis: z.string().trim().min(2).max(1000).optional(),
      symptoms: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
      vitals: vitalsSchema.optional(),
      prescriptions: z.array(prescriptionItemSchema).max(30).optional(),
      followUpDate: dateSchema.nullable().optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one field to update',
    }),
};

const recordIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

const patientIdParamSchema = {
  params: z.object({ patientId: objectIdSchema }),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const documentParamSchema = {
  params: z.object({
    id: objectIdSchema,
    docId: z.string().trim().uuid('Invalid document ID format'),
  }),
};

module.exports = {
  createMedicalRecordSchema,
  updateMedicalRecordSchema,
  recordIdParamSchema,
  patientIdParamSchema,
  documentParamSchema,
};
