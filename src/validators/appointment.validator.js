'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');
const { APPOINTMENT_STATUS } = require('../config/constants');
const { isValidTimezone } = require('../utils/timezone');

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format');

const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must use HH:mm 24-hour format');

const timezoneSchema = z
  .string()
  .trim()
  .refine(isValidTimezone, {
    message: 'Invalid IANA timezone (e.g., Asia/Kolkata)',
  });

const createAppointmentSchema = {
  body: z
    .object({
      doctorId: objectIdSchema,
      patientId: objectIdSchema.optional(), // Only Admin may supply on behalf of a patient
      queueDate: dateSchema,
      startTime: timeSchema,
      endTime: timeSchema.optional(), // Defaults to matching slot duration / avgConsultationMinutes
      timezone: timezoneSchema.optional(),
      reason: z.string().trim().max(400).optional().default(''),
    })
    .strict()
    .refine((d) => !d.endTime || d.endTime > d.startTime, {
      message: 'endTime must be later than startTime',
    }),
};

const listAppointmentsQuerySchema = {
  query: z.object({
    doctorId: objectIdSchema.optional(),
    patientId: objectIdSchema.optional(),
    departmentId: objectIdSchema.optional(),
    queueDate: dateSchema.optional(),
    dateFrom: dateSchema.optional(),
    dateTo: dateSchema.optional(),
    status: z.enum(Object.values(APPOINTMENT_STATUS)).optional(),
    sortBy: z.enum(['startAt', 'createdAt', 'queueDate']).default('startAt'),
    order: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const appointmentIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

const rescheduleAppointmentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      doctorId: objectIdSchema.optional(), // Defaults to current doctor
      queueDate: dateSchema,
      startTime: timeSchema,
      endTime: timeSchema.optional(),
      timezone: timezoneSchema.optional(),
      reason: z.string().trim().max(300).optional().default(''),
    })
    .strict()
    .refine((d) => !d.endTime || d.endTime > d.startTime, {
      message: 'endTime must be later than startTime',
    }),
};

const cancelAppointmentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      reason: z.string().trim().max(300).optional().default(''),
    })
    .strict()
    .optional()
    .default({ reason: '' }),
};

module.exports = {
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  appointmentIdParamSchema,
  rescheduleAppointmentSchema,
  cancelAppointmentSchema,
};
