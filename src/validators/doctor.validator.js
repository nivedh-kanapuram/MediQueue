'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');

const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must use HH:mm 24-hour format');

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format');

const weeklySlotSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: timeSchema,
    endTime: timeSchema,
    slotDurationMinutes: z.number().int().min(5).max(120).default(15),
  })
  .strict()
  .refine((s) => s.endTime > s.startTime, {
    message: 'endTime must be later than startTime',
  });

const createDoctorSchema = {
  body: z
    .object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().toLowerCase().email().max(150),
      phone: z.string().trim().min(7).max(20).optional(),
      password: z
        .string()
        .min(8)
        .max(72)
        .regex(/[A-Za-z]/, 'Password must contain a letter')
        .regex(/\d/, 'Password must contain a number'),
      departmentId: objectIdSchema,
      specialization: z.string().trim().min(2).max(120),
      qualifications: z.array(z.string().trim().min(1).max(80)).default([]),
      experienceYears: z.number().int().min(0).max(70).default(0),
      consultationFee: z.number().min(0).max(100000),
      avgConsultationMinutes: z.number().int().min(5).max(120).default(15),
      maxDailyPatients: z.number().int().min(1).max(200).default(25),
      weeklySchedule: z.array(weeklySlotSchema).default([]),
      isAvailable: z.boolean().default(true),
    })
    .strict(),
};

const updateDoctorSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      departmentId: objectIdSchema.optional(),
      specialization: z.string().trim().min(2).max(120).optional(),
      qualifications: z.array(z.string().trim().min(1).max(80)).optional(),
      experienceYears: z.number().int().min(0).max(70).optional(),
      consultationFee: z.number().min(0).max(100000).optional(),
      avgConsultationMinutes: z.number().int().min(5).max(120).optional(),
      maxDailyPatients: z.number().int().min(1).max(200).optional(),
      isAvailable: z.boolean().optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one field to update',
    }),
};

const doctorIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

const listDoctorsQuerySchema = {
  query: z.object({
    departmentId: objectIdSchema.optional(),
    departmentCode: z.string().trim().toUpperCase().optional(),
    specialization: z.string().trim().max(120).optional(),
    isAvailable: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    minFee: z.coerce.number().min(0).optional(),
    maxFee: z.coerce.number().min(0).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z
      .enum(['consultationFee', 'experienceYears', 'createdAt', 'specialization'])
      .default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
  }),
};

const doctorAvailabilityQuerySchema = {
  params: z.object({ id: objectIdSchema }),
  query: z.object({
    date: dateSchema.optional(),
  }),
};

const updateScheduleSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      weeklySchedule: z.array(weeklySlotSchema).max(21),
    })
    .strict(),
};

const addBlockedDateSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      date: dateSchema,
      reason: z.string().trim().max(200).default('Unavailable'),
    })
    .strict(),
};

const removeBlockedDateSchema = {
  params: z.object({
    id: objectIdSchema,
    date: dateSchema,
  }),
};

module.exports = {
  createDoctorSchema,
  updateDoctorSchema,
  doctorIdParamSchema,
  listDoctorsQuerySchema,
  doctorAvailabilityQuerySchema,
  updateScheduleSchema,
  addBlockedDateSchema,
  removeBlockedDateSchema,
  weeklySlotSchema,
};
